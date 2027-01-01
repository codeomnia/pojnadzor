/**
 * PostgREST returns at most `max-rows` (1000 by default) per request regardless
 * of `.limit()`. This helper pages through the full result set with `.range()`
 * so registries never get silently truncated.
 *
 * The query builder is expected to already contain `.select(...)` (without a
 * `count` option is fine). We deliberately do NOT request an exact/estimated
 * count here: registry tables render client-side and need every row anyway,
 * while the count query — especially `exact` under RLS — adds noticeable
 * latency. Pagination is driven purely by the number of rows each page returns.
 *
 * `countMode` is accepted for backwards compatibility with existing call sites
 * but is intentionally ignored.
 */
export async function fetchAllRows<T = any>(
  buildQuery: () => any,
  pageSize = 1000,
  _countMode?: 'exact' | 'estimated'
): Promise<T[]> {
  const first = await buildQuery().range(0, pageSize - 1);
  if (first.error) throw first.error;

  const firstRows = (first.data ?? []) as T[];
  if (firstRows.length === 0) return [];

  // Number of rows the server actually returned for one full page. This may be
  // lower than our requested pageSize if a server-side max-rows cap is set.
  const step = firstRows.length;
  const all: T[] = [...firstRows];

  // A short first page usually means the whole result fit in one request.
  // Issue one cheap probe to rule out a server-side cap smaller than pageSize.
  if (firstRows.length < pageSize) {
    const probe = await buildQuery().range(step, step + pageSize - 1);
    if (probe.error) throw probe.error;
    const more = (probe.data ?? []) as T[];
    if (more.length === 0) return all;
    all.push(...more);
  }

  // Fetch the remaining pages in parallel batches. Offsets advance by `step`
  // (the real per-page size) so no rows are skipped or duplicated. We stop as
  // soon as a page comes back short or empty (PostgREST returns 200 + [] for
  // ranges past the end).
  const PARALLEL = 8;
  let offset = all.length;
  let reachedEnd = false;

  while (!reachedEnd) {
    const offsets: number[] = [];
    for (let i = 0; i < PARALLEL; i++) {
      offsets.push(offset + i * step);
    }

    const results = await Promise.all(
      offsets.map((from) =>
        Promise.resolve(buildQuery().range(from, from + pageSize - 1))
      )
    );

    for (const res of results) {
      if (res.error) throw res.error;
      const rows = (res.data ?? []) as T[];
      if (rows.length === 0 || rows.length < step) {
        if (rows.length > 0) all.push(...rows);
        reachedEnd = true;
        break;
      }
      all.push(...rows);
    }

    offset += PARALLEL * step;

    // Safety valve: never loop forever if the server behaves unexpectedly.
    if (offset > 5_000_000) break;
  }

  return all;
}
