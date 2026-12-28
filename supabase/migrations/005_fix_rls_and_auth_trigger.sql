-- Migration 005: Fix RLS policies (profiles.role instead of JWT role),
-- add profiles.email, auth.users signup trigger, and secure notification_settings.
-- Идемпотентная миграция: безопасна при повторном запуске в Supabase SQL Editor.

-- ============================================================
-- 1. Колонка email в profiles + дозаполнение из auth.users
-- ============================================================
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;

UPDATE public.profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id
  AND (p.email IS NULL OR p.email = '');

-- ============================================================
-- 2. Вспомогательная SECURITY DEFINER функция для чтения роли
--    без рекурсии RLS и без зависимости от auth.jwt() ->> 'role'
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$;

REVOKE ALL ON FUNCTION public.get_my_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

-- ============================================================
-- 3. Триггер автосоздания профиля при регистрации в auth.users
-- ============================================================
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, department, role)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    NULLIF(NEW.raw_user_meta_data ->> 'department', ''),
    'inspector'
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================
-- 4. Пересборка RLS-политик (через get_my_role() вместо auth.jwt() ->> 'role')
-- ============================================================

-- --- profiles ---
DROP POLICY IF EXISTS "admin_all" ON public.profiles;
DROP POLICY IF EXISTS "inspector_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "admin_head_manage_profiles" ON public.profiles;

CREATE POLICY "profiles_select_own_or_manager" ON public.profiles
  FOR SELECT USING (
    auth.uid() = id
    OR public.get_my_role() IN ('head', 'admin')
  );

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND (
      public.get_my_role() IN ('head', 'admin')
      OR (
        role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
        AND department IS NOT DISTINCT FROM (SELECT p.department FROM public.profiles p WHERE p.id = auth.uid())
        AND zone_id IS NOT DISTINCT FROM (SELECT p.zone_id FROM public.profiles p WHERE p.id = auth.uid())
      )
    )
  );

CREATE POLICY "profiles_manage_admin_head" ON public.profiles
  FOR ALL USING (public.get_my_role() IN ('head', 'admin'))
  WITH CHECK (public.get_my_role() IN ('head', 'admin'));

-- --- zones ---
DROP POLICY IF EXISTS "admin_all" ON public.zones;
DROP POLICY IF EXISTS "inspector_own_dept" ON public.zones;
DROP POLICY IF EXISTS "head_all_departments_zones" ON public.zones;
DROP POLICY IF EXISTS "zones_read_inspector" ON public.zones;
DROP POLICY IF EXISTS "zones_manage_admin_head" ON public.zones;

CREATE POLICY "zones_select_authenticated" ON public.zones
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "zones_manage_admin_head" ON public.zones
  FOR ALL USING (public.get_my_role() IN ('head', 'admin'))
  WITH CHECK (public.get_my_role() IN ('head', 'admin'));

-- --- juridical_persons ---
DROP POLICY IF EXISTS "admin_all" ON public.juridical_persons;
DROP POLICY IF EXISTS "inspector_own_dept_jp" ON public.juridical_persons;
DROP POLICY IF EXISTS "head_all_departments_jp" ON public.juridical_persons;

CREATE POLICY "jp_access_policy" ON public.juridical_persons
  FOR ALL USING (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = juridical_persons.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = juridical_persons.zone_id)
        )
    )
  )
  WITH CHECK (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = juridical_persons.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = juridical_persons.zone_id)
        )
    )
  );

-- --- apartment_buildings ---
DROP POLICY IF EXISTS "admin_all" ON public.apartment_buildings;
DROP POLICY IF EXISTS "inspector_own_dept_ab" ON public.apartment_buildings;
DROP POLICY IF EXISTS "head_all_departments_ab" ON public.apartment_buildings;

CREATE POLICY "ab_access_policy" ON public.apartment_buildings
  FOR ALL USING (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = apartment_buildings.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = apartment_buildings.zone_id)
        )
    )
  )
  WITH CHECK (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = apartment_buildings.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = apartment_buildings.zone_id)
        )
    )
  );

-- --- fires ---
DROP POLICY IF EXISTS "admin_all" ON public.fires;
DROP POLICY IF EXISTS "inspector_own_dept_fires" ON public.fires;
DROP POLICY IF EXISTS "head_all_departments_fires" ON public.fires;

CREATE POLICY "fires_access_policy" ON public.fires
  FOR ALL USING (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = fires.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = fires.zone_id)
        )
    )
  )
  WITH CHECK (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = fires.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = fires.zone_id)
        )
    )
  );

-- --- ignitions ---
DROP POLICY IF EXISTS "admin_all" ON public.ignitions;
DROP POLICY IF EXISTS "inspector_own_dept_ignitions" ON public.ignitions;
DROP POLICY IF EXISTS "head_all_departments_ignitions" ON public.ignitions;

CREATE POLICY "ignitions_access_policy" ON public.ignitions
  FOR ALL USING (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = ignitions.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = ignitions.zone_id)
        )
    )
  )
  WITH CHECK (
    public.get_my_role() IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.department = ignitions.department
          OR (p.zone_id IS NOT NULL AND p.zone_id = ignitions.zone_id)
        )
    )
  );

-- --- notification_settings (защищаем telegram_bot_token от инспекторов и анонимов) ---
DROP POLICY IF EXISTS "notification_settings_read" ON public.notification_settings;
DROP POLICY IF EXISTS "notification_settings_read_all" ON public.notification_settings;
DROP POLICY IF EXISTS "notification_settings_admin_all" ON public.notification_settings;
DROP POLICY IF EXISTS "notification_settings_manage_admin_head" ON public.notification_settings;

CREATE POLICY "notification_settings_admin_head" ON public.notification_settings
  FOR ALL USING (public.get_my_role() IN ('head', 'admin'))
  WITH CHECK (public.get_my_role() IN ('head', 'admin'));

-- --- notification_log ---
DROP POLICY IF EXISTS "notification_log_read_all" ON public.notification_log;

CREATE POLICY "notification_log_admin_head" ON public.notification_log
  FOR SELECT USING (public.get_my_role() IN ('head', 'admin'));
