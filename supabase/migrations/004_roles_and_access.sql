-- Migration 004: Роли админа и инспектора ГПН, управление пользователями
-- Закон ПМР «О порядке проведения проверок» (ред. от 11.07.2026)

-- ============================================================
-- Ограничение на роль в профилях (только допустимые значения)
-- ============================================================
ALTER TABLE profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

ALTER TABLE profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('inspector', 'head', 'admin'));

-- ============================================================
-- RLS: Инспектор — только свое подразделение и зону
-- (полиции head/admin уже добавлены в 003, добавляем inspector)
-- ============================================================

-- juridical_persons: инспектор видит свой департамент или зону
DROP POLICY IF EXISTS "inspector_own_dept_jp" ON juridical_persons;
CREATE POLICY "inspector_own_dept_jp" ON juridical_persons
  FOR ALL USING (
    auth.jwt() ->> 'role' IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'inspector'
        AND (p.department = juridical_persons.department
             OR p.zone_id = juridical_persons.zone_id)
    )
  );

-- apartment_buildings: инспектор видит свой департамент или зону
DROP POLICY IF EXISTS "inspector_own_dept_ab" ON apartment_buildings;
CREATE POLICY "inspector_own_dept_ab" ON apartment_buildings
  FOR ALL USING (
    auth.jwt() ->> 'role' IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'inspector'
        AND (p.department = apartment_buildings.department
             OR p.zone_id = apartment_buildings.zone_id)
    )
  );

-- fires: инспектор видит свой департамент или зону
DROP POLICY IF EXISTS "inspector_own_dept_fires" ON fires;
CREATE POLICY "inspector_own_dept_fires" ON fires
  FOR ALL USING (
    auth.jwt() ->> 'role' IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'inspector'
        AND (p.department = fires.department
             OR p.zone_id = fires.zone_id)
    )
  );

-- ignitions: инспектор видит свой департамент или зону
DROP POLICY IF EXISTS "inspector_own_dept_ignitions" ON ignitions;
CREATE POLICY "inspector_own_dept_ignitions" ON ignitions
  FOR ALL USING (
    auth.jwt() ->> 'role' IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
        AND p.role = 'inspector'
        AND (p.department = ignitions.department
             OR p.zone_id = ignitions.zone_id)
    )
  );

-- ============================================================
-- RLS: Инспектор не может менять роли других пользователей
-- ============================================================
DROP POLICY IF EXISTS "inspector_own_profile" ON profiles;
CREATE POLICY "inspector_own_profile" ON profiles
  FOR ALL USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND auth.jwt() ->> 'role' IN ('inspector', 'head', 'admin')
    AND (
      -- Инспектор может менять только свои поля, не роль и неdepartment
      (auth.jwt() ->> 'role' = 'inspector'
       AND role IS NOT DISTINCT FROM (SELECT role FROM profiles WHERE id = auth.uid())
       AND department IS NOT DISTINCT FROM (SELECT department FROM profiles WHERE id = auth.uid()))
      OR auth.jwt() ->> 'role' IN ('head', 'admin')
    )
  );

-- Админ и head могут управлять всеми профилями
CREATE POLICY "admin_head_manage_profiles" ON profiles
  FOR ALL USING (auth.jwt() ->> 'role' IN ('head', 'admin'))
  WITH CHECK (auth.jwt() ->> 'role' IN ('head', 'admin'));

-- ============================================================
-- RLS: Зоны — админ и head управляют всеми, инспектор читает свою
-- ============================================================
DROP POLICY IF EXISTS "inspector_own_dept" ON zones;
CREATE POLICY "zones_read_inspector" ON zones
  FOR SELECT USING (
    auth.jwt() ->> 'role' IN ('head', 'admin')
    OR EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid() AND p.role = 'inspector' AND p.zone_id = zones.id
    )
  );

CREATE POLICY "zones_manage_admin_head" ON zones
  FOR ALL USING (auth.jwt() ->> 'role' IN ('head', 'admin'))
  WITH CHECK (auth.jwt() ->> 'role' IN ('head', 'admin'));

-- ============================================================
-- RLS: Настройки уведомлений — админ и head управляют, инспектор читает свою
-- ============================================================
DROP POLICY IF EXISTS "notification_settings_read_all" ON notification_settings;
DROP POLICY IF EXISTS "notification_settings_admin_all" ON notification_settings;

CREATE POLICY "notification_settings_read" ON notification_settings
  FOR SELECT USING (true);

CREATE POLICY "notification_settings_manage_admin_head" ON notification_settings
  FOR ALL USING (auth.jwt() ->> 'role' IN ('head', 'admin'))
  WITH CHECK (auth.jwt() ->> 'role' IN ('head', 'admin'));

-- ============================================================
-- Комментарии
-- ============================================================
COMMENT ON CONSTRAINT profiles_role_check ON profiles IS 'Роль пользователя: inspector (инспектор ГПН), head (руководитель), admin (администратор)';
COMMENT ON COLUMN profiles.role IS 'Роль пользователя в системе ПожНадзор';
