import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ExportButton } from '@/components/ExportButton';
import { RowDetail, hasDetailFields, type DetailField } from '@/components/RowDetail';
import { formatCellValue } from '@/lib/format';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Inbox,
  List,
  Layers,
} from 'lucide-react';

export interface DataRow {
  [key: string]: any;
}

interface Column<T> {
  key: keyof T;
  label: string;
  render?: (val: any, row: T) => React.ReactNode;
  /** Значение для выгрузки в Excel, если колонка вычисляемая (светофор, аномалия и т. п.). */
  exportValue?: (row: T) => string | number | null | undefined;
  /** Optional relative width weight for the desktop table layout. */
  width?: number;
}

export interface DataGroup {
  key: string;
  label: string;
  /** Полностью литеральный класс точки-индикатора группы. */
  dotClass?: string;
}

interface DataTableProps<T extends DataRow> {
  title?: string;
  columns: Column<T>[];
  data: T[];
  exportFilename?: string;
  emptyMessage?: string;
  rowLink?: (row: T) => string;
  showExport?: boolean;
  titleKey?: string;
  /** Дополнительный класс строки таблицы (например, цвет статуса). */
  rowClassName?: (row: T) => string | undefined;
  /** Включает режим группировки строк (сворачиваемые секции). */
  groupBy?: (row: T) => string;
  /** Порядок, подписи и индикаторы групп. */
  groups?: DataGroup[];
  /** Начальный вид: обычный список или группы. По умолчанию list (или выбор из localStorage). */
  defaultView?: 'list' | 'groups';
  /** Содержимое раскрывающейся детальной строки (длинные поля записи). */
  renderDetail?: (row: T) => React.ReactNode;
  /**
   * Поля раскрывающейся строки. Если у записи все поля пусты, шеврон и
   * кнопка «Подробнее» не показываются (нечего раскрывать).
   */
  detailFields?: (row: T) => DetailField[];
  /** Синхронизировать поиск с URL (?q=), чтобы ссылка сохраняла запрос. */
  syncUrlSearch?: boolean;
  /** Минимальная ширина таблицы в px: включает горизонтальную прокрутку широких реестров. */
  tableMinWidth?: number;
  /** Скрыть встроенный поиск (если поиск вынесен на уровень страницы). */
  hideSearch?: boolean;
}

const TITLE_KEYS = ['name', 'building_address', 'address', 'settlement', 'fire_card_number', 'object_name'];

// Relative column widths (weights, normalized to 100%) used for the fixed
// desktop table layout so long text columns get more room than short ones.
const COLUMN_WEIGHTS: Record<string, number> = {
  row_index: 4.5,
  department: 8,
  name: 19,
  management_org_info: 15,
  building_address: 14,
  address: 15,
  object_name: 15,
  factual_address: 14,
  planned_month_year: 8,
  control_case_raw: 10,
  control_case_zone: 5,
  control_case_number: 7,
  plan_event_date: 8,
  prescription_deadline: 8,
  prescription_due_date: 8,
  unscheduled_prescription_check: 8,
  work_suspension_date: 8,
  intensified_control_until: 8,
  intensified_control_check: 8,
  enhanced_regime_1_until: 8,
  enhanced_regime_2_until: 8,
  enhanced_inspection_1_date: 8,
  enhanced_inspection_2_date: 8,
  violations_found: 6,
  violations_fixed: 6,
  violations_resolved: 6,
  status_raw: 11,
  status: 11,
  traffic_light: 7,
  has_data_anomaly: 7,
  admin_measures: 12,
  notes: 12,
  act_status: 8,
  fire_card_number: 7,
  fire_date: 8,
  fire_time: 5.5,
  ignition_date: 8,
  settlement: 11,
  owner: 10,
  object: 10.5,
  area_sqm: 6.5,
  cause: 10.5,
  damage_amount: 7,
  guilty_person: 10.5,
  injured: 8,
  deceased: 8,
  decision: 11,
  measures: 11,
  vmk_date: 8,
  floors: 5.5,
  floors_count: 5.5,
};

function isEmpty(v: any) {
  return v === null || v === undefined || v === '';
}

function useResponsivePageSize() {
  const get = () =>
    typeof window !== 'undefined' && window.matchMedia('(max-width: 639px)').matches ? 10 : 25;
  const [size, setSize] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const handler = () => setSize(mq.matches ? 10 : 25);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return size;
}

const GROUP_PAGE_STEP = 50;

export function DataTable<T extends DataRow>({
  title = '',
  columns,
  data,
  exportFilename = 'export',
  emptyMessage = 'Нет данных',
  rowLink,
  showExport = true,
  titleKey,
  rowClassName,
  groupBy,
  groups,
  defaultView = 'list',
  renderDetail,
  detailFields,
  syncUrlSearch = false,
  tableMinWidth,
  hideSearch = false,
}: DataTableProps<T>) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState(() =>
    syncUrlSearch ? searchParams.get('q') ?? '' : ''
  );

  const updateSearch = (v: string) => {
    setSearch(v);
    if (!syncUrlSearch) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (v.trim()) next.set('q', v);
        else next.delete('q');
        return next;
      },
      { replace: true }
    );
  };

  const detailFor = (row: T): React.ReactNode | null => {
    if (renderDetail) return renderDetail(row);
    if (detailFields) return <RowDetail fields={detailFields(row)} />;
    return null;
  };
  const rowHasDetail = (row: T): boolean => {
    if (renderDetail) return true;
    if (detailFields) return hasDetailFields(detailFields(row));
    return false;
  };
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const pageSize = useResponsivePageSize();
  const rootRef = useRef<HTMLDivElement>(null);

  const viewStorageKey = `pn-dt-view-${exportFilename || 'table'}`;
  const [viewMode, setViewMode] = useState<'list' | 'groups'>(() => {
    if (!groupBy) return 'list';
    try {
      const saved = localStorage.getItem(viewStorageKey);
      if (saved === 'groups' || saved === 'list') return saved;
    } catch {
      /* localStorage недоступен */
    }
    return defaultView;
  });
  useEffect(() => {
    if (!groupBy) return;
    try {
      localStorage.setItem(viewStorageKey, viewMode);
    } catch {
      /* ignore */
    }
  }, [viewMode, viewStorageKey, groupBy]);

  // Состояние сворачиваемых групп и порогов «показать ещё».
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [groupLimits, setGroupLimits] = useState<Record<string, number>>({});
  // Раскрытые детальные строки.
  const [openRows, setOpenRows] = useState<Record<string, boolean>>({});
  const rowExpandKey = (row: T, i: number) => String((row as any)?.id ?? `row-${i}`);
  const toggleRow = (key: string) => setOpenRows((s) => ({ ...s, [key]: !s[key] }));

  useEffect(() => {
    setPage(1);
    setExpanded({});
  }, [search, data.length, sortKey, sortDir, pageSize]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return data;
    return data.filter((row) =>
      columns.some((c) => String(row[c.key] ?? '').toLowerCase().includes(q))
    );
  }, [data, search, columns]);

  const sorted = useMemo(() => {
    if (!sortKey) return filtered;
    const arr = [...filtered];
    arr.sort((a, b) => {
      const va = a[sortKey];
      const vb = b[sortKey];
      if (isEmpty(va) && isEmpty(vb)) return 0;
      if (isEmpty(va)) return 1;
      if (isEmpty(vb)) return -1;
      const na = Number(va);
      const nb = Number(vb);
      let cmp: number;
      if (!Number.isNaN(na) && !Number.isNaN(nb)) cmp = na - nb;
      else cmp = String(va).localeCompare(String(vb), 'ru', { numeric: true });
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return arr;
  }, [filtered, sortKey, sortDir]);

  const grouped = useMemo(() => {
    if (!groupBy) return [];
    const map = new Map<string, T[]>();
    for (const row of sorted) {
      const key = String(groupBy(row) ?? 'unknown');
      const bucket = map.get(key);
      if (bucket) bucket.push(row);
      else map.set(key, [row]);
    }
    const result: { key: string; label: string; dotClass?: string; rows: T[] }[] = [];
    const seen = new Set<string>();
    for (const g of groups ?? []) {
      const rows = map.get(g.key);
      if (rows && rows.length > 0) {
        result.push({ key: g.key, label: g.label, dotClass: g.dotClass, rows });
        seen.add(g.key);
      }
    }
    for (const [key, rows] of map.entries()) {
      if (!seen.has(key)) {
        result.push({ key, label: key === 'unknown' ? 'Без статуса' : key, rows });
      }
    }
    return result;
  }, [sorted, groupBy, groups]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const paged = useMemo(
    () => sorted.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [sorted, currentPage, pageSize]
  );

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const goToPage = (next: number) => {
    setPage(Math.max(1, Math.min(totalPages, next)));
    const el = rootRef.current;
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY - 84;
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
    }
  };

  const titleColumn = useMemo(() => {
    if (titleKey) {
      const explicit = columns.find((c) => String(c.key) === titleKey);
      if (explicit) return explicit;
    }
    return columns.find((c) => TITLE_KEYS.includes(String(c.key))) ?? null;
  }, [columns, titleKey]);

  const hasDeptColumn = useMemo(
    () => columns.some((c) => String(c.key) === 'department'),
    [columns]
  );

  const colWeights = useMemo(() => {
    const weights = columns.map((c) =>
      typeof c.width === 'number' && c.width > 0 ? c.width : COLUMN_WEIGHTS[String(c.key)] ?? 9
    );
    const arrowWeight = rowLink ? 3.5 : 0;
    const total = weights.reduce((a, b) => a + b, 0) + arrowWeight;
    return {
      cols: weights.map((w) => (w / total) * 100),
      arrow: (arrowWeight / total) * 100,
    };
  }, [columns, rowLink]);

  const colCount = columns.length + (rowLink ? 1 : 0);

  // Первая группа по умолчанию раскрыта, остальные — свернуты (экономим DOM).
  const isGroupOpen = (key: string, index: number) => collapsedGroups[key] ?? index === 0;
  const toggleGroup = (key: string, index: number) =>
    setCollapsedGroups((s) => ({ ...s, [key]: !(s[key] ?? index === 0) }));
  const groupLimit = (key: string) => groupLimits[key] ?? GROUP_PAGE_STEP;
  const showMoreGroup = (key: string) =>
    setGroupLimits((s) => ({ ...s, [key]: (s[key] ?? GROUP_PAGE_STEP) + GROUP_PAGE_STEP }));

  const toolbar = (
    <div className="flex flex-col gap-3 border-b border-ink-200/70 dark:border-ink-800/70 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        {title ? (
          <h2 className="font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">
            {title}
          </h2>
        ) : null}
        <span className="inline-flex items-center rounded-full bg-ink-100 dark:bg-ink-800 px-2.5 py-1 text-[11px] font-semibold text-ink-600 dark:text-ink-300">
          {filtered.length.toLocaleString('ru-RU')} записей
        </span>
        {search && filtered.length !== data.length && (
          <span className="hidden text-[11px] text-ink-400 sm:inline">
            из {data.length.toLocaleString('ru-RU')}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {groupBy && (
          <div className="inline-flex shrink-0 rounded-xl border border-ink-200 bg-ink-50 p-0.5 dark:border-ink-700 dark:bg-ink-800/60">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              title="Обычный список с постраничной навигацией"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${
                viewMode === 'list'
                  ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                  : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'
              }`}
            >
              <List className="h-3.5 w-3.5" /> Список
            </button>
            <button
              type="button"
              onClick={() => setViewMode('groups')}
              aria-pressed={viewMode === 'groups'}
              title="Сворачиваемые группы по статусу"
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${
                viewMode === 'groups'
                  ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                  : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'
              }`}
            >
              <Layers className="h-3.5 w-3.5" /> Группы
            </button>
          </div>
        )}
        {!hideSearch && (
          <div className="relative flex-1 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <input
              value={search}
              onChange={(e) => updateSearch(e.target.value)}
              placeholder="Поиск по таблице…"
              className="input-field !py-2 pl-9 pr-8 text-[13px]"
            />
            {search && (
              <button
                type="button"
                onClick={() => updateSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-ink-400 hover:text-ink-700 dark:hover:text-ink-200"
                aria-label="Очистить поиск"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
        {showExport && (
          <ExportButton
            data={sorted}
            filename={exportFilename}
            columns={columns as any}
          />
        )}
      </div>
    </div>
  );

  const empty = (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-ink-100 dark:bg-ink-800 text-ink-400">
        <Inbox className="h-6 w-6" />
      </span>
      <p className="text-sm font-semibold text-ink-800 dark:text-ink-100">
        {search ? 'Ничего не найдено' : emptyMessage}
      </p>
      <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
        {search ? 'Попробуйте изменить поисковый запрос' : 'Данные появятся здесь после добавления'}
      </p>
      {search && (
        <button
          type="button"
          onClick={() => setSearch('')}
          className="mt-3 text-xs font-semibold text-brand-600 dark:text-rose-300 hover:underline"
        >
          Сбросить поиск
        </button>
      )}
    </div>
  );

  const pager =
    sorted.length > pageSize ? (
      <div className="flex flex-col items-center justify-between gap-3 border-t border-ink-200/70 dark:border-ink-800/70 px-4 py-3 sm:flex-row">
        <p className="text-xs text-ink-500 dark:text-ink-400">
          Показано {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, sorted.length)} из{' '}
          {sorted.length.toLocaleString('ru-RU')}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 dark:border-ink-800 text-ink-600 dark:text-ink-300 disabled:opacity-40 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors"
            aria-label="Предыдущая страница"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[86px] text-center text-xs font-semibold text-ink-700 dark:text-ink-200">
            {currentPage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={currentPage >= totalPages}
            onClick={() => goToPage(currentPage + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 dark:border-ink-800 text-ink-600 dark:text-ink-300 disabled:opacity-40 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors"
            aria-label="Следующая страница"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    ) : null;

  const renderDesktopRow = (row: T, i: number) => {
    const hasDetail = rowHasDetail(row);
    return (
    <tr
      key={row.id ?? i}
      onClick={() => rowLink && navigate(rowLink(row))}
      className={`table-row-striped transition-colors hover:bg-brand-50/40 dark:hover:bg-brand-500/[0.06] ${
        rowLink ? 'cursor-pointer' : ''
      } ${rowClassName?.(row) ?? ''}`}
    >
      {columns.map((col, ci) => {
        const raw = row[col.key];
        const content = col.render ? col.render(raw, row) : isEmpty(raw) ? '—' : formatCellValue(raw);
        const isTitle = titleColumn && col.key === titleColumn.key;
        const rk = rowExpandKey(row, i);
        const rowOpen = !!openRows[rk];
        return (
          <td key={String(col.key)} className="table-cell !px-2.5 !py-2.5 text-center align-middle">
            <div className={hasDetail && ci === 0 ? 'inline-flex max-w-full items-center justify-center gap-1' : 'contents'}>
              <div className="min-w-0 text-center">
                {isTitle && row.department && !hasDeptColumn && (
                  <span className="mb-1 inline-flex max-w-full truncate rounded-md bg-ink-100 dark:bg-ink-800 px-1.5 py-0.5 text-[10px] font-semibold text-ink-500 dark:text-ink-300">
                    {row.department}
                  </span>
                )}
                {col.render ? (
                  <div className="break-words leading-snug text-center">{content}</div>
                ) : (
                  <div
                    className={`line-clamp-2 break-words leading-snug text-center ${
                      isEmpty(raw) ? 'text-ink-300 dark:text-ink-600' : ''
                    }`}
                    title={isEmpty(raw) ? undefined : String(raw)}
                  >
                    {content}
                  </div>
                )}
              </div>
              {hasDetail && ci === 0 && (
                <button
                  type="button"
                  aria-label={rowOpen ? 'Свернуть подробности' : 'Показать подробности'}
                  aria-expanded={rowOpen}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleRow(rk);
                  }}
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-ink-300 transition hover:bg-ink-200/70 hover:text-brand-600 dark:text-ink-500 dark:hover:bg-ink-700 dark:hover:text-rose-300"
                  title={rowOpen ? 'Свернуть подробности' : 'Показать подробности'}
                >
                  <ChevronRight
                    className={`h-3.5 w-3.5 transition-transform duration-200 ${rowOpen ? 'rotate-90' : ''}`}
                  />
                </button>
              )}
            </div>
          </td>
        );
      })}
      {rowLink && (
        <td className="table-cell !px-2 text-center">
          <Link
            to={rowLink(row)}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-400 transition-all hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-500/10 dark:hover:text-rose-300"
            aria-label="Открыть запись"
          >
            <ArrowRight className="h-4 w-4" />
          </Link>
        </td>
      )}
    </tr>
    );
  };

  const renderDesktopRows = (row: T, i: number) => {
    const rk = rowExpandKey(row, i);
    return (
      <Fragment key={rk}>
        {renderDesktopRow(row, i)}
        {openRows[rk] && rowHasDetail(row) && (
          <tr>
            <td
              colSpan={colCount}
              className="!p-4 align-top border-b border-ink-200 bg-ink-50/90 dark:border-ink-800 dark:bg-ink-950/50"
            >
              {detailFor(row)}
            </td>
          </tr>
        )}
      </Fragment>
    );
  };

  const renderMobileCard = (row: T, i: number) => {
    const rowKey = String(row.id ?? `${currentPage}-${i}`);
    const visibleCols = columns.filter((c) => {
      if (titleColumn && c.key === titleColumn.key) return false;
      if (c.key === 'row_index') return false;
      return true;
    });
    const showAll = expanded[rowKey];
    const picked = showAll ? visibleCols : visibleCols.filter((c) => !isEmpty(row[c.key])).slice(0, 4);
    const titleText = titleColumn ? row[titleColumn.key] : null;
    const hasDetail = rowHasDetail(row);
    return (
      <div
        key={rowKey}
        onClick={() => rowLink && navigate(rowLink(row))}
        className={`p-4 transition-colors active:bg-brand-50/50 dark:active:bg-brand-500/[0.06] ${
          rowLink ? 'cursor-pointer' : ''
        } ${rowClassName?.(row) ?? ''}`}
      >
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-7 min-w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 px-1.5 text-[11px] font-bold text-white shadow-sm">
            {row.row_index != null ? `№${row.row_index}` : i + 1}
          </span>
          <div className="min-w-0 flex-1">
            {row.department && !hasDeptColumn && (
              <span className="mb-1 inline-flex max-w-full truncate rounded-md bg-ink-100 dark:bg-ink-800 px-1.5 py-0.5 text-[10px] font-semibold text-ink-500 dark:text-ink-300">
                {row.department}
              </span>
            )}
            <p className="line-clamp-2 text-[14px] font-semibold leading-snug text-ink-900 dark:text-white">
              {titleColumn
                ? titleColumn.render
                  ? titleColumn.render(titleText, row)
                  : isEmpty(titleText)
                  ? 'Без названия'
                  : String(titleText)
                : `Запись № ${row.row_index ?? (currentPage - 1) * pageSize + i + 1}`}
            </p>
            {picked.length > 0 && (
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                {picked.map((c) => (
                  <div key={String(c.key)} className="min-w-0">
                    <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">
                      {c.label}
                    </dt>
                    <dd className="line-clamp-2 break-words text-[12px] text-ink-700 dark:text-ink-200">
                      {c.render
                        ? c.render(row[c.key], row)
                        : isEmpty(row[c.key])
                        ? '—'
                        : formatCellValue(row[c.key])}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
            {visibleCols.length > 4 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((s) => ({ ...s, [rowKey]: !s[rowKey] }));
                }}
                className="mt-2 text-[11px] font-semibold text-brand-600 dark:text-rose-300"
              >
                {showAll ? 'Свернуть' : 'Показать все поля'}
              </button>
            )}
            {hasDetail && (
              <div className="mt-2">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleRow(rowKey);
                  }}
                  aria-expanded={!!openRows[rowKey]}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-600 dark:text-rose-300"
                >
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-200 ${
                      openRows[rowKey] ? 'rotate-180' : '-rotate-90'
                    }`}
                  />
                  {openRows[rowKey] ? 'Скрыть подробности' : 'Подробнее'}
                </button>
                {openRows[rowKey] && (
                  <div
                    className="mt-2 rounded-xl border border-ink-200/80 bg-ink-50/80 p-3 dark:border-ink-800 dark:bg-ink-950/40"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {detailFor(row)}
                  </div>
                )}
              </div>
            )}
          </div>
          {rowLink && <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ink-300" />}
        </div>
      </div>
    );
  };

  const groupsMode = viewMode === 'groups' && !!groupBy;

  return (
    <div
      ref={rootRef}
      className="overflow-hidden rounded-2xl border border-ink-200/80 dark:border-ink-800/80 bg-white/90 dark:bg-ink-900/70 shadow-soft backdrop-blur-xl"
    >
      {toolbar}

      {sorted.length === 0 ? (
        empty
      ) : (
        <>
          {/* Desktop table: fixed layout so every column fits the page width;
              own scroll area keeps the header visible while scrolling rows */}
          <div className="hidden lg:block max-h-[72vh] overflow-auto">
            <table
              className="w-full table-fixed border-collapse"
              style={tableMinWidth ? { minWidth: tableMinWidth } : undefined}
            >
              <colgroup>
                {colWeights.cols.map((w, i) => (
                  <col key={i} style={{ width: `${w}%` }} />
                ))}
                {rowLink && <col style={{ width: `${colWeights.arrow}%` }} />}
              </colgroup>
              <thead>
                <tr>
                  {columns.map((col) => {
                    const active = sortKey === String(col.key);
                    return (
                      <th key={String(col.key)} className="table-header sticky top-0 z-20 !whitespace-normal !px-2.5 !py-2.5 align-middle text-center">
                        <button
                          type="button"
                          onClick={() => toggleSort(String(col.key))}
                          className={`group inline-flex items-start justify-center gap-1 text-center leading-tight transition-colors hover:text-brand-600 dark:hover:text-rose-300 ${
                            active ? 'text-brand-600 dark:text-rose-300' : ''
                          }`}
                          title={`Сортировать: ${col.label}`}
                        >
                          <span>{col.label}</span>
                          {active ? (
                            sortDir === 'asc' ? (
                              <ArrowUp className="mt-0.5 h-3 w-3 shrink-0" />
                            ) : (
                              <ArrowDown className="mt-0.5 h-3 w-3 shrink-0" />
                            )
                          ) : (
                            <ArrowUpDown className="mt-0.5 h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-50" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                  {rowLink && <th className="table-header sticky top-0 z-20 !w-9 !px-2" aria-label="Открыть" />}
                </tr>
              </thead>
              {groupsMode ? (
                grouped.map((g, gi) => {
                  const open = isGroupOpen(g.key, gi);
                  const cap = groupLimit(g.key);
                  const visibleRows = open ? g.rows.slice(0, cap) : [];
                  const remaining = g.rows.length - cap;
                  return (
                    <tbody key={g.key}>
                      <tr
                        className="cursor-pointer select-none"
                        onClick={() => toggleGroup(g.key, gi)}
                      >
                        <td
                          colSpan={colCount}
                          className="border-y border-ink-200 bg-ink-50/90 !px-3 !py-2 dark:border-ink-800 dark:bg-ink-800/60"
                        >
                          <div className="flex items-center gap-2">
                            <ChevronDown
                              className={`h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 ${
                                open ? '' : '-rotate-90'
                              }`}
                            />
                            {g.dotClass && (
                              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${g.dotClass}`} />
                            )}
                            <span className="text-[12px] font-extrabold uppercase tracking-wide text-ink-700 dark:text-ink-200">
                              {g.label}
                            </span>
                            <span className="rounded-full bg-ink-200/70 px-2 py-0.5 text-[10px] font-bold tabular-nums text-ink-600 dark:bg-ink-700 dark:text-ink-200">
                              {g.rows.length}
                            </span>
                          </div>
                        </td>
                      </tr>
                      {visibleRows.map((row, i) => renderDesktopRows(row, i))}
                      {open && remaining > 0 && (
                        <tr>
                          <td colSpan={colCount} className="!border-0 bg-transparent !p-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                showMoreGroup(g.key);
                              }}
                              className="w-full py-2 text-[12px] font-bold text-brand-600 transition-colors hover:bg-brand-50 dark:text-rose-300 dark:hover:bg-brand-500/10"
                            >
                              Показать ещё {Math.min(GROUP_PAGE_STEP, remaining)} из {remaining}
                            </button>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  );
                })
              ) : (
                <tbody>{paged.map((row, i) => renderDesktopRows(row, i))}</tbody>
              )}
            </table>
          </div>

          {/* Mobile / tablet card list */}
          <div className="divide-y divide-ink-100 dark:divide-ink-800/60 lg:hidden">
            {groupsMode
              ? grouped.map((g, gi) => {
                  const open = isGroupOpen(g.key, gi);
                  const cap = groupLimit(g.key);
                  const visibleRows = open ? g.rows.slice(0, cap) : [];
                  const remaining = g.rows.length - cap;
                  return (
                    <div key={g.key}>
                      <button
                        type="button"
                        onClick={() => toggleGroup(g.key, gi)}
                        className="flex w-full items-center gap-2 bg-ink-50/90 px-4 py-2.5 text-left dark:bg-ink-800/60"
                      >
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 ${
                            open ? '' : '-rotate-90'
                          }`}
                        />
                        {g.dotClass && (
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${g.dotClass}`} />
                        )}
                        <span className="text-[12px] font-extrabold uppercase tracking-wide text-ink-700 dark:text-ink-200">
                          {g.label}
                        </span>
                        <span className="ml-auto rounded-full bg-ink-200/70 px-2 py-0.5 text-[10px] font-bold tabular-nums text-ink-600 dark:bg-ink-700 dark:text-ink-200">
                          {g.rows.length}
                        </span>
                      </button>
                      {open && (
                        <div className="divide-y divide-ink-100 dark:divide-ink-800/60">
                          {visibleRows.map((row, i) => renderMobileCard(row, i))}
                          {remaining > 0 && (
                            <button
                              type="button"
                              onClick={() => showMoreGroup(g.key)}
                              className="w-full py-2.5 text-[12px] font-bold text-brand-600 dark:text-rose-300"
                            >
                              Показать ещё {Math.min(GROUP_PAGE_STEP, remaining)} из {remaining}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              : paged.map((row, i) => renderMobileCard(row, i))}
          </div>

          {!groupsMode && pager}
        </>
      )}
    </div>
  );
}

export default DataTable;
