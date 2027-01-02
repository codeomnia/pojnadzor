import { DEPARTMENTS } from '@/types';

/**
 * PostgREST returns at most `max-rows` (1000 by default) per request regardless
 * of `.limit()`. These helpers page through the full result set with `.range()`
 * so registries never get silently truncated.
 *
 * We deliberately do NOT request an exact/estimated count here: registry tables
 * render client-side and need every row anyway, while the count query —
 * especially `exact` under RLS — adds noticeable latency. Pagination is driven
 * purely by the number of rows each page returns.
 */

/** Описание выборки, которое передаётся в фабрику запроса. */
export interface DepartmentScope {
  /** Конкретное подразделение. */
  department?: string;
  /** Только записи без подразделения (`department IS NULL`). */
  onlyNullDepartment?: boolean;
  /** Исключить перечисленные подразделения (записи с прочими/опечатанными). */
  excludeDepartments?: string[];
}

export interface FetchByDepartmentOptions {
  pageSize?: number;
  /** Ограничить выборку одним подразделением (фильтр в интерфейсе). */
  department?: string | null;
  /** Справочник подразделений (по умолчанию — канонический DEPARTMENTS). */
  departments?: readonly string[];
}

/** Формирует значение для PostgREST-оператора `in`/`not.in`: ("a","b"). */
export function pgrestInList(values: readonly string[]): string {
  return `(${values.map((v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`;
}

const PARALLEL = 8;

/**
 * Последовательная пагинация с параллельными батчами (для любого запроса).
 * Оставлена для случаев, когда разбиение по подразделениям неприменимо.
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

/**
 * Быстрая пагинация для выборки в пределах одного подразделения.
 * Первые две страницы запрашиваются параллельно (в одном подразделении
 * редко больше 2000 строк), поэтому типично укладывается в один RTT.
 */
async function fetchShallowPages<T>(buildQuery: () => any, pageSize: number): Promise<T[]> {
  const [p0, p1] = await Promise.all([
    Promise.resolve(buildQuery().range(0, pageSize - 1)),
    Promise.resolve(buildQuery().range(pageSize, 2 * pageSize - 1)),
  ]);
  if (p0.error) throw p0.error;
  if (p1.error) throw p1.error;

  const r0 = (p0.data ?? []) as T[];
  const r1 = (p1.data ?? []) as T[];

  // Сервер вернул меньше запрошенной страницы — либо данных мало, либо
  // max-rows меньше pageSize. Во втором случае диапазоны выше могли
  // пропустить строки, поэтому перечитываем выборку обычной пагинацией.
  if (r0.length < pageSize && r1.length > 0) {
    return fetchAllRows<T>(buildQuery, pageSize);
  }

  const all = [...r0, ...r1];
  if (r1.length < r0.length || r0.length === 0) return all;

  // Больше двух страниц (редкий случай для одного подразделения):
  // продолжаем параллельными батчами с реальным шагом сервера.
  const step = r0.length;
  let offset = 2 * step;
  let reachedEnd = false;
  while (!reachedEnd) {
    const offsets: number[] = [];
    for (let i = 0; i < PARALLEL; i++) offsets.push(offset + i * step);
    const results = await Promise.all(
      offsets.map((from) => Promise.resolve(buildQuery().range(from, from + pageSize - 1)))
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
    if (offset > 5_000_000) break;
  }
  return all;
}

/**
 * Загружает таблицу целиком, разбивая выборку по подразделениям и выполняя
 * их параллельно. В отличие от глубокой OFFSET-пагинации по всей таблице
 * (3–4 секунды на страницу под RLS) каждая выборка неглубокая и использует
 * индекс `(department, row_index, id)`, поэтому весь реестр приходит за один
 * «раунд» запросов (~1.5 с вместо 7–9 с).
 *
 * Порядок результата: подразделения в порядке `departments` (DEPARTMENTS),
 * внутри — как отсортирует запрос (row_index, id); в конце — страховочные
 * записи без подразделения / с неизвестным названием.
 *
 * `buildQuery` должен применить переданный scope к уже отсортированному
 * запросу: `.eq('department', scope.department)` и т. п.
 */
export async function fetchAllByDepartment<T = any>(
  buildQuery: (scope: DepartmentScope) => any,
  options: FetchByDepartmentOptions = {}
): Promise<T[]> {
  const pageSize = options.pageSize ?? 1000;
  const known = options.departments ?? DEPARTMENTS;
  const single = options.department ?? null;
  const targets = single ? [single] : [...known];

  // Все подразделения и страховочные выборки запускаются одновременно.
  const jobs: Promise<T[]>[] = targets.map((dept) =>
    fetchShallowPages<T>(() => buildQuery({ department: dept }), pageSize)
  );
  if (!single) {
    jobs.push(
      fetchShallowPages<T>(() => buildQuery({ onlyNullDepartment: true }), pageSize),
      fetchShallowPages<T>(
        () => buildQuery({ excludeDepartments: [...known] }),
        pageSize
      )
    );
  }

  const chunks = await Promise.all(jobs);
  return chunks.flat();
}
