/**
 * «Многоэтажки»: совместимость с прежней схемой apartment_buildings
 * до применения supabase/schema.sql и единообразное приведение старых
 * имён колонок к каноническим полям multistory_buildings.
 */

export const MULTISTORY_TABLE = 'multistory_buildings';

/** Признак ошибки «таблицы/колонки ещё нет в схеме» (PostgREST/Postgres). */
export function isMissingSchemaError(err: unknown): boolean {
  const e = err as any;
  const msg = String(e?.message || e?.details || e || '');
  const code = String(e?.code || '');
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    /Could not find the .* column/i.test(msg) ||
    /Could not find the table/i.test(msg) ||
    /schema cache/i.test(msg) ||
    /relation .* does not exist/i.test(msg) ||
    /column .* does not exist/i.test(msg)
  );
}

function toIntOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value) : null;
  const m = String(value).match(/^-?\d+/);
  if (!m) return null;
  const n = parseInt(m[0], 10);
  return Number.isNaN(n) ? null : n;
}

/**
 * Старая запись apartment_buildings / совместимого представления →
 * канонические поля multistory_buildings. Текстовые остатки нарушений
 * сохраняются в *_raw, чтобы их можно было показать в карточке.
 */
export function normalizeLegacyMultistory(row: any): any {
  if (!row) return row;

  const legacyFound =
    row.violations_found_raw ?? (typeof row.violations_found === 'string' ? row.violations_found : null);
  const legacyResolvedRaw =
    row.violations_resolved_raw ??
    (typeof row.violations_fixed === 'string' ? row.violations_fixed : null);
  const resolvedFromLegacy =
    typeof row.violations_resolved === 'number'
      ? row.violations_resolved
      : typeof row.violations_fixed === 'number'
      ? row.violations_fixed
      : toIntOrNull(row.violations_fixed);

  return {
    ...row,
    management_org_info: row.management_org_info ?? row.name ?? null,
    building_address: row.building_address ?? null,
    floors_count:
      row.floors_count != null ? toIntOrNull(row.floors_count) : toIntOrNull(row.floors),
    vmk_date: row.vmk_date ?? null,
    violations_found:
      typeof row.violations_found === 'number' ? row.violations_found : null,
    violations_resolved: resolvedFromLegacy,
    violations_found_raw: legacyFound,
    violations_resolved_raw: legacyResolvedRaw,
    prescription_due_date: row.prescription_due_date ?? row.prescription_deadline ?? null,
    enhanced_regime_1_until:
      row.enhanced_regime_1_until ?? row.intensified_control_until ?? null,
    enhanced_regime_2_until: row.enhanced_regime_2_until ?? null,
    enhanced_inspection_1_date:
      row.enhanced_inspection_1_date ?? row.intensified_control_check ?? null,
    enhanced_inspection_2_date: row.enhanced_inspection_2_date ?? null,
    unscheduled_prescription_check: row.unscheduled_prescription_check ?? null,
    status_raw: row.status_raw ?? row.status ?? null,
    status_code: row.status_code ?? null,
    has_data_anomaly: row.has_data_anomaly === true,
    anomaly_note: row.anomaly_note ?? null,
    import_hash: row.import_hash ?? null,
  };
}
