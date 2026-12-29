-- ============================================================
-- Идемпотентный скрипт применения всех миграций ПожНадзор
-- Версия 2: добавляет недостающие колонки zone_id в существующие таблицы
-- Выполните один раз в Supabase SQL Editor
-- ============================================================

-- ============================================================
-- 001: Базовые таблицы (создаём только если не existent)
-- ============================================================

CREATE TABLE IF NOT EXISTS zones (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  zone_number INTEGER UNIQUE NOT NULL CHECK (zone_number > 0),
  name TEXT,
  inspector_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  department TEXT,
  role TEXT NOT NULL DEFAULT 'inspector' CHECK (role IN ('inspector', 'head', 'admin')),
  zone_id INTEGER REFERENCES zones(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS juridical_persons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,
  name TEXT,
  object_name TEXT,
  factual_address TEXT,
  planned_month_year TEXT,
  control_case_raw TEXT,
  control_case_zone INTEGER,
  control_case_number TEXT,
  plan_event_date DATE,
  prescription_deadline DATE,
  unscheduled_prescription_check DATE,
  work_suspension_date DATE,
  intensified_control_until DATE,
  intensified_control_check DATE,
  violations_found INTEGER,
  violations_fixed INTEGER,
  admin_measures TEXT,
  notes TEXT,
  status TEXT,
  zone_id INTEGER REFERENCES zones(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS apartment_buildings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,
  name TEXT,
  building_address TEXT,
  floors INTEGER,
  vmk_date DATE,
  violations_found TEXT,
  violations_fixed TEXT,
  prescription_deadline DATE,
  intensified_control_until DATE,
  intensified_control_check DATE,
  status TEXT,
  notes TEXT,
  zone_id INTEGER REFERENCES zones(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS fires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,
  fire_card_number TEXT,
  fire_date DATE,
  fire_time TIME,
  settlement TEXT,
  address TEXT,
  owner TEXT,
  object TEXT,
  cause TEXT,
  guilty_person TEXT,
  damage_amount NUMERIC,
  injured TEXT,
  deceased TEXT,
  decision TEXT,
  measures TEXT,
  notes TEXT,
  zone_id INTEGER REFERENCES zones(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ignitions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT NOT NULL,
  row_index INTEGER NOT NULL,
  ignition_date DATE,
  settlement TEXT,
  address TEXT,
  owner TEXT,
  object TEXT,
  area_sqm NUMERIC,
  cause TEXT,
  guilty_person TEXT,
  decision TEXT,
  notes TEXT,
  zone_id INTEGER REFERENCES zones(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================================
-- Добавляем недостающие колонки zone_id в существующие таблицы
-- (если таблица была создана ранее без этой колонки)
-- ============================================================

ALTER TABLE juridical_persons ADD COLUMN IF NOT EXISTS zone_id INTEGER REFERENCES zones(id);
ALTER TABLE apartment_buildings ADD COLUMN IF NOT EXISTS zone_id INTEGER REFERENCES zones(id);
ALTER TABLE fires ADD COLUMN IF NOT EXISTS zone_id INTEGER REFERENCES zones(id);
ALTER TABLE ignitions ADD COLUMN IF NOT EXISTS zone_id INTEGER REFERENCES zones(id);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS zone_id INTEGER REFERENCES zones(id);

-- ============================================================
-- 002: Уникальные индексы, функция рабочих дней, праздник, view
-- ============================================================

CREATE TABLE IF NOT EXISTS holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE UNIQUE NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE OR REPLACE FUNCTION add_working_days(start_date DATE, days INTEGER)
RETURNS DATE
LANGUAGE plpgsql
STABLE
SET search_path = public
AS $$
DECLARE
  result DATE := start_date;
  added INTEGER := 0;
  d_day INTEGER;
  h_count INTEGER;
BEGIN
  WHILE added < days LOOP
    result := result + INTERVAL '1 day';
    d_day := EXTRACT(ISODOW FROM result)::INTEGER;
    SELECT COUNT(*) INTO h_count FROM holidays WHERE holiday_date = result;
    IF d_day <= 5 AND h_count = 0 THEN
      added := added + 1;
    END IF;
  END LOOP;
  RETURN result;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_juridical_persons_dept_row
  ON juridical_persons(department, row_index);

CREATE UNIQUE INDEX IF NOT EXISTS uq_apartment_buildings_dept_row
  ON apartment_buildings(department, row_index);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fires_dept_row
  ON fires(department, row_index);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ignitions_dept_row
  ON ignitions(department, row_index);

CREATE OR REPLACE VIEW v_inspection_deadlines AS
SELECT
  id, department, zone_id, 'juridical_person' AS entity_type, row_index, name,
  plan_event_date AS inspection_date,
  prescription_deadline AS act_deadline,
  add_working_days(prescription_deadline, 10) AS plan_act_deadline,
  add_working_days(prescription_deadline, 3) AS unscheduled_act_deadline,
  intensified_control_until, status, created_at
FROM juridical_persons WHERE prescription_deadline IS NOT NULL

UNION ALL

SELECT
  id, department, zone_id, 'apartment_building' AS entity_type, row_index, name,
  vmk_date AS inspection_date,
  prescription_deadline AS act_deadline,
  add_working_days(prescription_deadline, 10) AS plan_act_deadline,
  add_working_days(prescription_deadline, 3) AS unscheduled_act_deadline,
  intensified_control_until, status, created_at
FROM apartment_buildings WHERE prescription_deadline IS NOT NULL;

-- ============================================================
-- 003: Колонка email в profiles, настройки уведомлений, лог
-- ============================================================

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS email TEXT;

UPDATE profiles p SET email = u.email FROM auth.users u WHERE p.id = u.id AND p.email IS NULL;

CREATE TABLE IF NOT EXISTS notification_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT UNIQUE NOT NULL,
  telegram_bot_token TEXT,
  notify_before_days INTEGER DEFAULT 2,
  enabled BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notification_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,
  entity_id UUID NOT NULL,
  department TEXT NOT NULL,
  notification_type TEXT NOT NULL,
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  telegram_chat_id TEXT
);

-- ============================================================
-- 004/005: RLS политики, SECURITY DEFINER функции, приватная схема
-- ============================================================

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE OR REPLACE FUNCTION private.get_my_role()
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, private
AS $$
DECLARE
  v_role text;
BEGIN
  SELECT p.role INTO v_role FROM public.profiles p WHERE p.id = auth.uid();
  RETURN COALESCE(v_role, 'inspector');
END;
$$;
REVOKE ALL ON FUNCTION private.get_my_role() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.get_my_role() TO authenticated;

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

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, department, role, zone_id, created_at, updated_at)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data ->> 'full_name',
          NEW.raw_user_meta_data ->> 'department', 'inspector', NULL, NOW(), NOW())
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'on_auth_user_created' AND tgrelid = 'auth.users'::regclass
  ) THEN
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END $$;

ALTER VIEW public.v_inspection_deadlines SET (security_invoker = true);

-- Включаем RLS на всех таблицах
ALTER TABLE zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE juridical_persons ENABLE ROW LEVEL SECURITY;
ALTER TABLE apartment_buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE fires ENABLE ROW LEVEL SECURITY;
ALTER TABLE ignitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_log ENABLE ROW LEVEL SECURITY;

-- Политики: зоны
DROP POLICY IF EXISTS zones_read_inspector ON zones;
DROP POLICY IF EXISTS zones_manage_admin_head ON zones;
CREATE POLICY zones_read_inspector ON zones FOR SELECT USING (
  private.get_my_role() = 'inspector' AND zone_id = zones.id
);
CREATE POLICY zones_manage_admin_head ON zones FOR ALL USING (private.is_admin_or_head());

-- Политики: профили
DROP POLICY IF EXISTS inspector_own_profile ON profiles;
DROP POLICY IF EXISTS head_admin_manage_profiles ON profiles;
CREATE POLICY inspector_own_profile ON profiles FOR ALL USING (auth.uid() = id);
CREATE POLICY head_admin_manage_profiles ON profiles FOR ALL USING (private.is_admin_or_head());

-- Политики: juridical_persons
DROP POLICY IF EXISTS inspector_own_dept_jp ON juridical_persons;
DROP POLICY IF EXISTS admin_head_manage_jp ON juridical_persons;
CREATE POLICY inspector_own_dept_jp ON juridical_persons FOR ALL USING (
  private.get_my_role() = 'inspector' AND (department = juridical_persons.department OR zone_id = juridical_persons.zone_id)
);
CREATE POLICY admin_head_manage_jp ON juridical_persons FOR ALL USING (private.is_admin_or_head());

-- Политики: apartment_buildings
DROP POLICY IF EXISTS inspector_own_dept_ab ON apartment_buildings;
DROP POLICY IF EXISTS admin_head_manage_ab ON apartment_buildings;
CREATE POLICY inspector_own_dept_ab ON apartment_buildings FOR ALL USING (
  private.get_my_role() = 'inspector' AND (department = apartment_buildings.department OR zone_id = apartment_buildings.zone_id)
);
CREATE POLICY admin_head_manage_ab ON apartment_buildings FOR ALL USING (private.is_admin_or_head());

-- Политики: fires
DROP POLICY IF EXISTS inspector_own_dept_fires ON fires;
DROP POLICY IF EXISTS admin_head_manage_fires ON fires;
CREATE POLICY inspector_own_dept_fires ON fires FOR ALL USING (
  private.get_my_role() = 'inspector' AND (department = fires.department OR zone_id = fires.zone_id)
);
CREATE POLICY admin_head_manage_fires ON fires FOR ALL USING (private.is_admin_or_head());

-- Политики: ignitions
DROP POLICY IF EXISTS inspector_own_dept_ignitions ON ignitions;
DROP POLICY IF EXISTS admin_head_manage_ignitions ON ignitions;
CREATE POLICY inspector_own_dept_ignitions ON ignitions FOR ALL USING (
  private.get_my_role() = 'inspector' AND (department = ignitions.department OR zone_id = ignitions.zone_id)
);
CREATE POLICY admin_head_manage_ignitions ON ignitions FOR ALL USING (private.is_admin_or_head());

-- Политики: notification_settings
DROP POLICY IF EXISTS notification_settings_read ON notification_settings;
DROP POLICY IF EXISTS notification_settings_manage_admin_head ON notification_settings;
CREATE POLICY notification_settings_read ON notification_settings FOR SELECT USING (private.is_admin_or_head());
CREATE POLICY notification_settings_manage_admin_head ON notification_settings FOR ALL USING (private.is_admin_or_head());

-- Политики: notification_log
DROP POLICY IF EXISTS notification_log_read ON notification_log;
CREATE POLICY notification_log_read ON notification_log FOR SELECT USING (private.is_admin_or_head());

-- Политики: holidays
DROP POLICY IF EXISTS holidays_read_all ON holidays;
CREATE POLICY holidays_read_all ON holidays FOR SELECT USING (true);

-- ============================================================
-- Индексы для ускорения выборок
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_juridical_persons_dept ON juridical_persons(department);
CREATE INDEX IF NOT EXISTS idx_juridical_persons_zone ON juridical_persons(zone_id);
CREATE INDEX IF NOT EXISTS idx_juridical_persons_control_zone ON juridical_persons(control_case_zone);
CREATE INDEX IF NOT EXISTS idx_apartment_buildings_dept ON apartment_buildings(department);
CREATE INDEX IF NOT EXISTS idx_apartment_buildings_zone ON apartment_buildings(zone_id);
CREATE INDEX IF NOT EXISTS idx_fires_dept ON fires(department);
CREATE INDEX IF NOT EXISTS idx_fires_zone ON fires(zone_id);
CREATE INDEX IF NOT EXISTS idx_fires_date ON fires(fire_date);
CREATE INDEX IF NOT EXISTS idx_ignitions_dept ON ignitions(department);
CREATE INDEX IF NOT EXISTS idx_ignitions_zone ON ignitions(zone_id);
CREATE INDEX IF NOT EXISTS idx_ignitions_date ON ignitions(ignition_date);

-- ============================================================
-- Проверка: список созданных таблиц и колонок zone_id
-- ============================================================
SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name;

SELECT table_name, column_name FROM information_schema.columns 
WHERE table_schema = 'public' AND column_name = 'zone_id' 
ORDER BY table_name;
