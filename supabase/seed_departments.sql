-- ============================================================================
-- ПожНадзор — справочник подразделений (8 реальных подразделений ГПН)
-- Идемпотентно: выполнять после supabase/schema.sql.
-- ============================================================================

INSERT INTO public.departments (name, short_name, sort_order) VALUES
  ('ОВПП Днестровск', 'ОВПП', 1),
  ('СВПЧ - 1', 'СВПЧ-1', 2),
  ('СВПЧ - 2', 'СВПЧ-2', 3),
  ('СВПЧ - 3', 'СВПЧ-3', 4),
  ('СВПЧ - 6', 'СВПЧ-6', 5),
  ('СВПЧ - 7', 'СВПЧ-7', 6),
  ('СВПЧ - 8', 'СВПЧ-8', 7),
  ('СВПЧ - 9', 'СВПЧ-9', 8)
ON CONFLICT (name) DO UPDATE
  SET short_name = EXCLUDED.short_name,
      sort_order = EXCLUDED.sort_order;

-- Привязка существующих записей реестра к справочнику
UPDATE public.legal_entities le
SET department_id = d.id
FROM public.departments d
WHERE btrim(le.department) = d.name
  AND (le.department_id IS NULL OR le.department_id <> d.id);

-- Контрольный запрос: подразделения и количество записей
SELECT
  d.sort_order,
  d.name,
  d.short_name,
  COUNT(le.id) AS legal_entities_count
FROM public.departments d
LEFT JOIN public.legal_entities le ON le.department_id = d.id
GROUP BY d.sort_order, d.name, d.short_name
ORDER BY d.sort_order;
