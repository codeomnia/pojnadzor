-- Migration 002: Idempotent import, working days, inspection deadlines view
-- Закон ПМР «О порядке проведения проверок» (ред. от 11.07.2026)

-- ============================================================
-- Таблица праздничных дней (ручное заполнение по календарю ПМР)
-- ============================================================
CREATE TABLE IF NOT EXISTS holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  holiday_date DATE UNIQUE NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE holidays ENABLE ROW LEVEL SECURITY;

-- Админы и инспекторы читают праздники
CREATE POLICY "holidays_read_all" ON holidays FOR SELECT USING (true);

-- ============================================================
-- Функция: добавление рабочих дней (пн-пт, без праздников)
-- ============================================================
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
    d_day := EXTRACT(ISODOW FROM result)::INTEGER; -- 1=пн, 7=вс
    SELECT COUNT(*) INTO h_count FROM holidays WHERE holiday_date = result;
    IF d_day <= 5 AND h_count = 0 THEN
      added := added + 1;
    END IF;
  END LOOP;
  RETURN result;
END;
$$;

COMMENT ON FUNCTION add_working_days(DATE, INTEGER) IS 'Добавляет рабочие дни (пн-пт, без праздников из таблицы holidays)';

-- ============================================================
-- Уникальные индексы для идемпотентного импорта (upsert)
-- ============================================================
CREATE UNIQUE INDEX IF NOT EXISTS uq_juridical_persons_dept_row
  ON juridical_persons(department, row_index);

CREATE UNIQUE INDEX IF NOT EXISTS uq_apartment_buildings_dept_row
  ON apartment_buildings(department, row_index);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fires_dept_row
  ON fires(department, row_index);

CREATE UNIQUE INDEX IF NOT EXISTS uq_ignitions_dept_row
  ON ignitions(department, row_index);

-- ============================================================
-- Представление: унифицированные сроки проверок и актов
-- ============================================================
CREATE OR REPLACE VIEW v_inspection_deadlines
WITH (security_invoker = true) AS
SELECT
  id,
  department,
  zone_id,
  'juridical_person' AS entity_type,
  row_index,
  name,
  plan_event_date AS inspection_date,
  prescription_deadline AS act_deadline,
  add_working_days(prescription_deadline, 10) AS plan_act_deadline,      -- ст. 10: плановая — 10 раб. дней
  add_working_days(prescription_deadline, 3) AS unscheduled_act_deadline, -- ст. 10: внеплановая — 3 раб. дня
  intensified_control_until,
  status,
  created_at
FROM juridical_persons
WHERE prescription_deadline IS NOT NULL

UNION ALL

SELECT
  id,
  department,
  zone_id,
  'apartment_building' AS entity_type,
  row_index,
  name,
  vmk_date AS inspection_date,
  prescription_deadline AS act_deadline,
  add_working_days(prescription_deadline, 10) AS plan_act_deadline,
  add_working_days(prescription_deadline, 3) AS unscheduled_act_deadline,
  intensified_control_until,
  status,
  created_at
FROM apartment_buildings
WHERE prescription_deadline IS NOT NULL;

COMMENT ON VIEW v_inspection_deadlines IS 'Унифицированные сроки проверок и актов по Закону ПМР';

-- ============================================================
-- Индексы для быстрого поиска просрочки на базовых таблицах
-- ============================================================
CREATE INDEX IF NOT EXISTS idx_jp_prescription_deadline ON juridical_persons(prescription_deadline);
CREATE INDEX IF NOT EXISTS idx_ab_prescription_deadline ON apartment_buildings(prescription_deadline);
