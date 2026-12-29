-- Migration 006: Роль «Начальник отделения ГПН» (department_head)
-- Начальник отделения видит и редактирует данные только своего подразделения.
-- Исключение: начальник отделения СВПЧ - 8 дополнительно видит ОВПП Днестровск.
-- Идемпотентно: скрипт можно запускать повторно в Supabase SQL Editor.
-- Закон ПМР «О порядке проведения проверок» (ред. от 11.07.2026)

-- ============================================================
-- 1. Допустимые роли в профилях
-- ============================================================
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('inspector', 'department_head', 'head', 'admin'));

COMMENT ON CONSTRAINT profiles_role_check ON public.profiles IS
  'Роль пользователя: inspector (инспектор ГПН), department_head (начальник отделения ГПН), head (руководитель), admin (администратор)';

-- ============================================================
-- 2. SECURITY DEFINER функции в приватной схеме
-- ============================================================
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- Роль текущего пользователя (дублируем из 005, чтобы миграция была самодостаточной)
CREATE OR REPLACE FUNCTION private.get_my_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT COALESCE(
    (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()),
    'inspector'
  );
$$;

REVOKE ALL ON FUNCTION private.get_my_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.get_my_role() TO authenticated;

-- Является ли пользователь руководителем или администратором
CREATE OR REPLACE FUNCTION private.is_admin_or_head()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT private.get_my_role() IN ('admin', 'head');
$$;

REVOKE ALL ON FUNCTION private.is_admin_or_head() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_admin_or_head() TO authenticated;

-- Подразделение текущего пользователя
CREATE OR REPLACE FUNCTION private.get_my_department()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT NULLIF(btrim(p.department), '')
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION private.get_my_department() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.get_my_department() TO authenticated;

-- Зона текущего пользователя (profiles.zone_id)
CREATE OR REPLACE FUNCTION private.get_my_zone_id()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT p.zone_id
  FROM public.profiles p
  WHERE p.id = auth.uid();
$$;

REVOKE ALL ON FUNCTION private.get_my_zone_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.get_my_zone_id() TO authenticated;

-- Подразделения, доступные начальнику отделения:
-- своё подразделение + для СВПЧ - 8 дополнительно ОВПП Днестровск.
CREATE OR REPLACE FUNCTION private.get_my_departments()
RETURNS text[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, private
AS $$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN p.department = 'СВПЧ - 8'
          THEN ARRAY['СВПЧ - 8', 'ОВПП Днестровск']::text[]
        WHEN NULLIF(btrim(p.department), '') IS NOT NULL
          THEN ARRAY[btrim(p.department)]::text[]
        ELSE ARRAY[]::text[]
      END
      FROM public.profiles p
      WHERE p.id = auth.uid()
    ),
    ARRAY[]::text[]
  );
$$;

REVOKE ALL ON FUNCTION private.get_my_departments() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.get_my_departments() TO authenticated;

-- ============================================================
-- 3. RLS: начальник отделения — только свои подразделения
--    (СВПЧ - 8 + ОВПП Днестровск для начальника СВПЧ - 8)
-- ============================================================

-- juridical_persons
DROP POLICY IF EXISTS "department_head_manage_jp" ON public.juridical_persons;
CREATE POLICY "department_head_manage_jp" ON public.juridical_persons
  FOR ALL
  USING (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  )
  WITH CHECK (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  );

-- apartment_buildings
DROP POLICY IF EXISTS "department_head_manage_ab" ON public.apartment_buildings;
CREATE POLICY "department_head_manage_ab" ON public.apartment_buildings
  FOR ALL
  USING (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  )
  WITH CHECK (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  );

-- fires
DROP POLICY IF EXISTS "department_head_manage_fires" ON public.fires;
CREATE POLICY "department_head_manage_fires" ON public.fires
  FOR ALL
  USING (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  )
  WITH CHECK (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  );

-- ignitions
DROP POLICY IF EXISTS "department_head_manage_ignitions" ON public.ignitions;
CREATE POLICY "department_head_manage_ignitions" ON public.ignitions
  FOR ALL
  USING (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  )
  WITH CHECK (
    private.get_my_role() = 'department_head'
    AND department = ANY (private.get_my_departments())
  );

-- zones: начальник отделения видит зоны, которые встречаются в его подразделениях
DROP POLICY IF EXISTS "department_head_read_zones" ON public.zones;
CREATE POLICY "department_head_read_zones" ON public.zones
  FOR SELECT
  USING (
    private.get_my_role() = 'department_head'
    AND EXISTS (
      SELECT 1
      FROM public.juridical_persons jp
      WHERE jp.department = ANY (private.get_my_departments())
        AND (
          jp.zone_id = zones.id
          OR jp.control_case_zone = zones.zone_number
        )
    )
  );

-- ============================================================
-- 4. RLS: инспектор — своё подразделение или своя зона
--    (закрепляем корректные политики, не завися от версии 004/005)
-- ============================================================
DROP POLICY IF EXISTS "inspector_own_dept_jp" ON public.juridical_persons;
CREATE POLICY "inspector_own_dept_jp" ON public.juridical_persons
  FOR ALL
  USING (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  )
  WITH CHECK (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  );

DROP POLICY IF EXISTS "inspector_own_dept_ab" ON public.apartment_buildings;
CREATE POLICY "inspector_own_dept_ab" ON public.apartment_buildings
  FOR ALL
  USING (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  )
  WITH CHECK (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  );

DROP POLICY IF EXISTS "inspector_own_dept_fires" ON public.fires;
CREATE POLICY "inspector_own_dept_fires" ON public.fires
  FOR ALL
  USING (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  )
  WITH CHECK (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  );

DROP POLICY IF EXISTS "inspector_own_dept_ignitions" ON public.ignitions;
CREATE POLICY "inspector_own_dept_ignitions" ON public.ignitions
  FOR ALL
  USING (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  )
  WITH CHECK (
    private.get_my_role() = 'inspector'
    AND (
      department = private.get_my_department()
      OR zone_id = private.get_my_zone_id()
    )
  );

DROP POLICY IF EXISTS "zones_read_inspector" ON public.zones;
CREATE POLICY "zones_read_inspector" ON public.zones
  FOR SELECT
  USING (
    private.get_my_role() = 'inspector'
    AND id = private.get_my_zone_id()
  );

-- ============================================================
-- Комментарии
-- ============================================================
COMMENT ON FUNCTION private.get_my_department() IS 'Подразделение текущего пользователя из profiles';
COMMENT ON FUNCTION private.get_my_zone_id() IS 'Зона текущего пользователя (profiles.zone_id)';
COMMENT ON FUNCTION private.get_my_departments() IS 'Подразделения, доступные начальнику отделения ГПН (для СВПЧ - 8 также ОВПП Днестровск)';
