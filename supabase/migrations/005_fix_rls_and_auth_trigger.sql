-- Migration 005: Fix RLS policies (profiles.role instead of JWT role),
-- add profiles.email, auth.users signup trigger, and secure notification_settings.
-- Идепотентная миграция: безопасна при повторном запуске в Supabase SQL Editor.
-- Закон ПМР «О порядке проведения проверок» (ред. от 11.07.2026)

-- ============================================================
-- 1. Приватная схема (не экспонируется в Data API / REST)
-- ============================================================
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

-- ============================================================
-- 2. SECURITY DEFINER функции в приватной схеме
--    (заменяют проверку auth.jwt() ->> 'role', которая всегда 'authenticated')
-- ============================================================

-- Функция получения роли пользователя из таблицы profiles
CREATE OR REPLACE FUNCTION private.get_my_role()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_role text;
BEGIN
  SELECT p.role INTO v_role
  FROM public.profiles p
  WHERE p.id = auth.uid();
  RETURN COALESCE(v_role, 'inspector');
END;
$$;

REVOKE ALL ON FUNCTION private.get_my_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.get_my_role() TO authenticated;

-- Функция проверки, является ли пользователь админом или head
CREATE OR REPLACE FUNCTION private.is_admin_or_head()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
BEGIN
  RETURN private.get_my_role() IN ('admin', 'head');
END;
$$;

REVOKE ALL ON FUNCTION private.is_admin_or_head() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.is_admin_or_head() TO authenticated;

-- ============================================================
-- 3. Колонка email в profiles + дозаполнение из auth.users
-- ============================================================
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS email text;

UPDATE public.profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id
  AND p.email IS NULL;

-- ============================================================
-- 4. Триггер автосоздания профиля при регистрации через auth.users
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    department,
    role,
    zone_id,
    created_at,
    updated_at
  )
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data ->> 'full_name',
    NEW.raw_user_meta_data ->> 'department',
    'inspector',
    NULL,
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

-- Добавляем триггер на вставку в auth.users (если ещё не существует)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'on_auth_user_created'
      AND tgrelid = 'auth.users'::regclass
  ) THEN
    CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

-- ============================================================
-- 5. SECURITY INVOKER на представление v_inspection_deadlines
-- ============================================================
ALTER VIEW public.v_inspection_deadlines
SET (security_invoker = true);

-- ============================================================
-- 6. RLS: таблицы данных — инспектор видит свой отдел/зону, head/admins — всё
--    (заменяем auth.jwt() ->> 'role' на private.get_my_role())
-- ============================================================

-- juridical_persons
DROP POLICY IF EXISTS "admin_head_manage_jp" ON public.juridical_persons;
DROP POLICY IF EXISTS "inspector_own_dept_jp" ON public.juridical_persons;

CREATE POLICY "admin_head_manage_jp" ON public.juridical_persons
  FOR ALL USING (private.is_admin_or_head());

CREATE POLICY "inspector_own_dept_jp" ON public.juridical_persons
  FOR ALL USING (
    private.get_my_role() = 'inspector'
    AND (
      department = juridical_persons.department
      OR zone_id = juridical_persons.zone_id
    )
  );

-- apartment_buildings
DROP POLICY IF EXISTS "admin_head_manage_ab" ON public.apartment_buildings;
DROP POLICY IF EXISTS "inspector_own_dept_ab" ON public.apartment_buildings;

CREATE POLICY "admin_head_manage_ab" ON public.apartment_buildings
  FOR ALL USING (private.is_admin_or_head());

CREATE POLICY "inspector_own_dept_ab" ON public.apartment_buildings
  FOR ALL USING (
    private.get_my_role() = 'inspector'
    AND (
      department = apartment_buildings.department
      OR zone_id = apartment_buildings.zone_id
    )
  );

-- fires
DROP POLICY IF EXISTS "admin_head_manage_fires" ON public.fires;
DROP POLICY IF EXISTS "inspector_own_dept_fires" ON public.fires;

CREATE POLICY "admin_head_manage_fires" ON public.fires
  FOR ALL USING (private.is_admin_or_head());

CREATE POLICY "inspector_own_dept_fires" ON public.fires
  FOR ALL USING (
    private.get_my_role() = 'inspector'
    AND (
      department = fires.department
      OR zone_id = fires.zone_id
    )
  );

-- ignitions
DROP POLICY IF EXISTS "admin_head_manage_ignitions" ON public.ignitions;
DROP POLICY IF EXISTS "inspector_own_dept_ignitions" ON public.ignitions;

CREATE POLICY "admin_head_manage_ignitions" ON public.ignitions
  FOR ALL USING (private.is_admin_or_head());

CREATE POLICY "inspector_own_dept_ignitions" ON public.ignitions
  FOR ALL USING (
    private.get_my_role() = 'inspector'
    AND (
      department = ignitions.department
      OR zone_id = ignitions.zone_id
    )
  );

-- zones
DROP POLICY IF EXISTS "head_all_departments_zones" ON public.zones;
DROP POLICY IF EXISTS "zones_read_inspector" ON public.zones;

CREATE POLICY "head_all_departments_zones" ON public.zones
  FOR ALL USING (private.is_admin_or_head());

CREATE POLICY "zones_read_inspector" ON public.zones
  FOR SELECT USING (
    private.get_my_role() = 'inspector'
    AND zone_id = zones.id
  );

-- profiles (инспектор читает свой профиль, head/admin — все)
DROP POLICY IF EXISTS "inspector_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "head_admin_manage_profiles" ON public.profiles;

CREATE POLICY "inspector_own_profile" ON public.profiles
  FOR ALL USING (auth.uid() = id);

CREATE POLICY "head_admin_manage_profiles" ON public.profiles
  FOR ALL USING (private.is_admin_or_head());

-- ============================================================
-- 7. RLS: настройки уведомлений — только head и admin
-- ============================================================
DROP POLICY IF EXISTS "notification_settings_read_all" ON public.notification_settings;
DROP POLICY IF EXISTS "notification_settings_admin_all" ON public.notification_settings;
DROP POLICY IF EXISTS "notification_settings_read" ON public.notification_settings;
DROP POLICY IF EXISTS "notification_settings_manage_admin_head" ON public.notification_settings;

CREATE POLICY "notification_settings_read" ON public.notification_settings
  FOR SELECT USING (private.is_admin_or_head());

CREATE POLICY "notification_settings_manage_admin_head" ON public.notification_settings
  FOR ALL USING (private.is_admin_or_head());

-- ============================================================
-- 8. RLS: лог уведомлений — только head и admin
-- ============================================================
DROP POLICY IF EXISTS "notification_log_read_all" ON public.notification_log;
DROP POLICY IF EXISTS "notification_log_read" ON public.notification_log;

CREATE POLICY "notification_log_read" ON public.notification_log
  FOR SELECT USING (private.is_admin_or_head());

-- ============================================================
-- Комментарии
-- ============================================================
COMMENT ON FUNCTION private.get_my_role() IS 'Возвращает роль текущего пользователя из таблицы profiles (SECURITY DEFINER)';
COMMENT ON FUNCTION private.is_admin_or_head() IS 'Возвращает true, если роль пользователя admin или head';
COMMENT ON TABLE public.notification_settings IS 'Настройки уведомлений (доступно только head/admin)';
COMMENT ON TABLE public.notification_log IS 'История отправленных уведомлений (доступно только head/admin)';
