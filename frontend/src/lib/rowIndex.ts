import { supabase } from '@/lib/supabase';

/**
 * Returns the next free per-department row number ("№ п/п").
 * Each department has its own independent numbering column.
 */
export async function getNextRowIndex(table: string, department: string): Promise<number> {
  const { data, error } = await supabase
    .from(table)
    .select('row_index')
    .eq('department', department)
    .order('row_index', { ascending: false })
    .limit(1);

  if (error) throw error;
  const max = data && data.length > 0 ? Number(data[0].row_index) || 0 : 0;
  return max + 1;
}

/**
 * Inserts a row into one of the registry tables. These tables require
 * `department` and a unique per-department `row_index`, which are computed
 * here. A concurrent insert that grabs the same number is retried.
 */
export async function insertWithRowIndex(
  table: string,
  payload: Record<string, any>,
  department: string
): Promise<void> {
  let lastError: any = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const row_index = await getNextRowIndex(table, department);
    const { error } = await supabase
      .from(table)
      .insert({ ...payload, department, row_index });

    if (!error) return;
    lastError = error;

    // 23505 = unique_violation: someone else took this number — recompute and retry.
    if (error.code !== '23505') throw error;
  }

  throw lastError ?? new Error('Не удалось определить следующий номер записи');
}
