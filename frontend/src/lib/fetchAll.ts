/**
 * PostgREST returns at most `max-rows` (1000 by default) per request regardless
 * of `.limit()`. This helper pages through the full result set with `.range()`
 * so registries and statistics never get silently truncated.
 *
 * The query builder is expected to use `select('*', { count: 'exact' })`:
 * the first request discovers the total and the server-side page size, then
 * all remaining pages are fetched in parallel.
 *
 * For statistics and quick-overview counts, use `count: 'estimated'` — it
 * returns a fast approximate total (server-side limit 50 rows) and is
 * orders of magnitude faster than `count: 'exact'`.  Pagination tables
 * should keep `count: 'exact'` if exact page counts are required.
 */
export async function fetchAllRows<T = any>(
  buildQuery: () => any,
  pageSize = 1000,
  countMode: 'exact' | 'estimated' = 'estimated'
): Promise<T[]> {
  const selectCount = countMode === 'exact' ? '{ count: 'exact' }' : '{ count: 'estimated' }';
  const first = await buildQuery().range(0, pageSize - 1).select(selectCount);
  if (first.error) throw first.error;

  const firstRows = (first.data ?? []) as T[];
  // estimated count may return null if no rows; fall back to 0
  const total = typeof first.count === 'number' ? first.count : 0;
  if (firstRows.length === 0) return [];

  // Number of rows the server actually returned for one page (may be lower
  // than our requested pageSize if a server-side max-rows cap is configured).
  const step = firstRows.length;

  if (total !== null && firstRows.length >= total) return firstRows;
  if (total === null && firstRows.length < pageSize) return firstRows;

  const all: T[] = [...firstRows];

  if (total === null) {
    // Unknown total: page sequentially until an empty page is returned.
    let from = step;
    for (let i = 0; i < 500; i++) {
      const res = await buildQuery().range(from, from + pageSize - 1).select(selectCount);
      if (res.error) throw res.error;
      const rows = (res.data ?? []) as T[];
      if (rows.length === 0) break;
      all.push(...rows);
      from += rows.length;
    }
    return all;
  }

  // Known total: fetch the remaining ranges in parallel batches.
  const ranges: [number, number][] = [];
  for (let from = step; from < total; from += step) {
    ranges.push([from, Math.min(from + step - 1, total - 1)]);
  }

  const PARALLEL = 8;
  for (let i = 0; i < ranges.length; i += PARALLEL) {
    const batch = ranges.slice(i, i + PARALLEL);
    const results = await Promise.all(
      batch.map(([from, to]) => Promise.resolve(buildQuery().range(from, to).select(selectCount)))
    );
    for (const res of results) {
      if (res.error) throw res.error;
      all.push(...((res.data ?? []) as T[]));
    }
  }

  return all;
}
