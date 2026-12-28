-- Migration 003: Manager role, Telegram notifications, notification settings
-- Закон ПМР «О порядке проведения проверок» (ред. от 11.07.2026)

-- ============================================================
-- Расширяем профили: Telegram chat ID для уведомлений
-- ============================================================
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS telegram_chat_id TEXT;

-- ============================================================
-- Настройки уведомлений по подразделению
-- ============================================================
CREATE TABLE IF NOT EXISTS notification_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department TEXT UNIQUE NOT NULL,
  telegram_bot_token TEXT,
  notify_before_days INTEGER DEFAULT 2,   -- за сколько дней до срока присылать напоминание
  enabled BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE notification_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "notification_settings_read_all" ON notification_settings FOR SELECT USING (true);
CREATE POLICY "notification_settings_admin_all" ON notification_settings FOR ALL USING (
  auth.jwt() ->> 'role' = 'admin'
);

-- ============================================================
-- История отправленных уведомлений (чтобы не дублировать)
-- ============================================================
CREATE TABLE IF NOT EXISTS notification_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type TEXT NOT NULL,              -- 'juridical_person' | 'apartment_building'
  entity_id UUID NOT NULL,
  department TEXT NOT NULL,
  notification_type TEXT NOT NULL,        -- 'act_deadline_warning' | 'act_overdue' | 'intensified_control'
  sent_at TIMESTAMPTZ DEFAULT NOW(),
  telegram_chat_id TEXT
);

ALTER TABLE notification_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "notification_log_read_all" ON notification_log FOR SELECT USING (true);

-- ============================================================
-- Индексы для быстрого поиска уведомлений
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_notification_log_entity ON notification_log(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_notification_log_dept ON notification_log(department);

-- ============================================================
-- RLS: руководитель (head) видит все подразделения
-- ============================================================
-- Политики для juridical_persons (дополняют существующие)
CREATE POLICY "head_all_departments_jp" ON juridical_persons
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role = 'head'
    )
  );

CREATE POLICY "head_all_departments_ab" ON apartment_buildings
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role = 'head'
    )
  );

CREATE POLICY "head_all_departments_fires" ON fires
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role = 'head'
    )
  );

CREATE POLICY "head_all_departments_ignitions" ON ignitions
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role = 'head'
    )
  );

CREATE POLICY "head_all_departments_zones" ON zones
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM profiles p
      WHERE p.id = auth.uid()
      AND p.role = 'head'
    )
  );

-- ============================================================
-- Комментарии
-- ============================================================
COMMENT ON COLUMN profiles.telegram_chat_id IS 'ID чата Telegram для отправки уведомлений о сроках проверок';
COMMENT ON TABLE notification_settings IS 'Настройки уведомлений по подразделению (бот, порог дней, включено)';
COMMENT ON TABLE notification_log IS 'История отправленных уведомлений (защита от дублей)';
