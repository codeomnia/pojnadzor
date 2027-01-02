-- Migration 007: усиленный режим — I-перевод 3 мес. → II-перевод 3 мес.
-- База для I-перевода у многоэтажек: дата внеплановой проверки исполнения
-- предписания (unscheduled_prescription_check), по аналогии с юр. лицами.
-- Идемпотентно: скрипт можно запускать повторно в Supabase SQL Editor.
-- Закон ПМР «О порядке проведения проверок» (ред. от 11.07.2026)

-- ============================================================
-- 1. Дата внеплановой проверки исполнения предписания у многоэтажек
-- ============================================================
ALTER TABLE public.multistory_buildings
  ADD COLUMN IF NOT EXISTS unscheduled_prescription_check DATE;

COMMENT ON COLUMN public.multistory_buildings.unscheduled_prescription_check IS
  'Дата внеплановой проверки исполнения предписания — база для 3-месячного срока I-перевода усиленного режима';

-- ============================================================
-- 2. Совместимое представление apartment_buildings (+ новая колонка в конце)
-- ============================================================
CREATE OR REPLACE VIEW public.apartment_buildings AS
SELECT
  id, department, department_id, row_index,
  management_org_info, management_org_info AS name,
  building_address,
  floors_count, floors_count AS floors,
  vmk_date,
  violations_found, violations_resolved, violations_resolved AS violations_fixed,
  violations_found_raw, violations_resolved_raw,
  prescription_due_date, prescription_due_date AS prescription_deadline,
  enhanced_regime_1_until, enhanced_regime_1_until AS intensified_control_until,
  enhanced_regime_2_until,
  enhanced_inspection_1_date, enhanced_inspection_1_date AS intensified_control_check,
  enhanced_inspection_2_date,
  status_raw, status_raw AS status, status_code,
  notes, has_data_anomaly, anomaly_note, import_hash,
  source_file, source_sheet, source_row, zone_id, created_at, updated_at,
  unscheduled_prescription_check
FROM public.multistory_buildings;

ALTER VIEW public.apartment_buildings SET (security_invoker = true);

-- ============================================================
-- 3. Представление сроков (+ колонка в конце обоих SELECT)
-- ============================================================
CREATE OR REPLACE VIEW public.v_inspection_deadlines AS
SELECT
  id, department, zone_id, 'juridical_person' AS entity_type, row_index, name,
  plan_event_date AS inspection_date,
  prescription_deadline AS act_deadline,
  add_working_days(prescription_deadline, 10) AS plan_act_deadline,
  add_working_days(prescription_deadline, 3) AS unscheduled_act_deadline,
  intensified_control_until, status, created_at,
  status_code, enhanced_regime_1_until, enhanced_regime_2_until,
  enhanced_inspection_1_date, enhanced_inspection_2_date, has_data_anomaly,
  unscheduled_prescription_check
FROM public.legal_entities WHERE prescription_deadline IS NOT NULL

UNION ALL

SELECT
  id, department, zone_id, 'multistory_building' AS entity_type, row_index,
  management_org_info AS name,
  vmk_date AS inspection_date,
  prescription_due_date AS act_deadline,
  add_working_days(prescription_due_date, 10) AS plan_act_deadline,
  add_working_days(prescription_due_date, 3) AS unscheduled_act_deadline,
  enhanced_regime_1_until AS intensified_control_until,
  status_raw AS status, created_at,
  status_code, enhanced_regime_1_until, enhanced_regime_2_until,
  enhanced_inspection_1_date, enhanced_inspection_2_date, has_data_anomaly,
  unscheduled_prescription_check
FROM public.multistory_buildings WHERE prescription_due_date IS NOT NULL;

ALTER VIEW public.v_inspection_deadlines SET (security_invoker = true);
GRANT SELECT ON public.v_inspection_deadlines TO authenticated;

COMMENT ON VIEW public.v_inspection_deadlines IS 'Унифицированные сроки проверок и актов по Закону ПМР (ред. 11.07.2026)';
