import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ExportButton } from '@/components/ExportButton';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ArrowRight,
  X,
  ChevronLeft,
  ChevronRight,
  Inbox,
} from 'lucide-react';

export interface DataRow {
  [key: string]: any;
}

interface Column<T> {
  key: keyof T;
  label: string;
  render?: (val: any, row: T) => React.ReactNode;
  /** Р—РЅР°С‡РµРЅРёРµ РґР»СЏ РІС‹РіСЂСѓР·РєРё РІ Excel, РµСЃР»Рё РєРѕР»РѕРЅРєР° РІС‹С‡РёСЃР»СЏРµРјР°СЏ (СЃРІРµС‚РѕС„РѕСЂ, Р°РЅРѕРјР°Р»РёСЏ Рё С‚. Рї.). */
  exportValue?: (row: T) => string | number | null | undefined;
  /** Optional relative width weight for the desktop table layout. */
  width?: number;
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
  traffic_light: 7,
  has_data_anomaly: 7,
  admin_measures: 12,
  notes: 12,
  status: 7,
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

export function DataTable<T extends DataRow>({
  title = '',
  columns,
  data,
  exportFilename = 'export',
  emptyMessage = 'РќРµС‚ РґР°РЅРЅС‹С…',
  rowLink,
  showExport = true,
  titleKey,
}: DataTableProps<T>) {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const pageSize = useResponsivePageSize();
  const rootRef = useRef<HTMLDivElement>(null);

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

  const toolbar = (
    <div className="flex flex-col gap-3 border-b border-ink-200/70 dark:border-ink-800/70 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        {title ? (
          <h2 className="font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">
            {title}
          </h2>
        ) : null}
        <span className="inline-flex items-center rounded-full bg-ink-100 dark:bg-ink-800 px-2.5 py-1 text-[11px] font-semibold text-ink-600 dark:text-ink-300">
          {filtered.length.toLocaleString('ru-RU')} Р·Р°РїРёСЃРµР№
        </span>
        {search && filtered.length !== data.length && (
          <span className="hidden text-[11px] text-ink-400 sm:inline">
            РёР· {data.length.toLocaleString('ru-RU')}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1 sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="РџРѕРёСЃРє РїРѕ С‚Р°Р±Р»РёС†РµвЂ¦"
            className="input-field !py-2 pl-9 pr-8 text-[13px]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-ink-400 hover:text-ink-700 dark:hover:text-ink-200"
              aria-label="РћС‡РёСЃС‚РёС‚СЊ РїРѕРёСЃРє"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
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
        {search ? 'РќРёС‡РµРіРѕ РЅРµ РЅР°Р№РґРµРЅРѕ' : emptyMessage}
      </p>
      <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">
        {search ? 'РџРѕРїСЂРѕР±СѓР№С‚Рµ РёР·РјРµРЅРёС‚СЊ РїРѕРёСЃРєРѕРІС‹Р№ Р·Р°РїСЂРѕСЃ' : 'Р”Р°РЅРЅС‹Рµ РїРѕСЏРІСЏС‚СЃСЏ Р·РґРµСЃСЊ РїРѕСЃР»Рµ РґРѕР±Р°РІР»РµРЅРёСЏ'}
      </p>
      {search && (
        <button
          type="button"
          onClick={() => setSearch('')}
          className="mt-3 text-xs font-semibold text-brand-600 dark:text-rose-300 hover:underline"
        >
          РЎР±СЂРѕСЃРёС‚СЊ РїРѕРёСЃРє
        </button>
      )}
    </div>
  );

  const pager =
    sorted.length > pageSize ? (
      <div className="flex flex-col items-center justify-between gap-3 border-t border-ink-200/70 dark:border-ink-800/70 px-4 py-3 sm:flex-row">
        <p className="text-xs text-ink-500 dark:text-ink-400">
          РџРѕРєР°Р·Р°РЅРѕ {(currentPage - 1) * pageSize + 1}вЂ“{Math.min(currentPage * pageSize, sorted.length)} РёР·{' '}
          {sorted.length.toLocaleString('ru-RU')}
        </p>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => goToPage(currentPage - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink-200 dark:border-ink-800 text-ink-600 dark:text-ink-300 disabled:opacity-40 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors"
            aria-label="РџСЂРµРґС‹РґСѓС‰Р°СЏ СЃС‚СЂР°РЅРёС†Р°"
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
            aria-label="РЎР»РµРґСѓСЋС‰Р°СЏ СЃС‚СЂР°РЅРёС†Р°"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    ) : null;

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
          {/* Desktop table: fixed layout so every column fits the page width */}
          <div className="hidden lg:block">
            <table className="w-full table-fixed border-collapse">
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
                      <th key={String(col.key)} className="table-header !whitespace-normal !px-2.5 !py-2.5 align-bottom">
                        <button
                          type="button"
                          onClick={() => toggleSort(String(col.key))}
                          className={`group inline-flex items-start gap-1 text-left leading-tight transition-colors hover:text-brand-600 dark:hover:text-rose-300 ${
                            active ? 'text-brand-600 dark:text-rose-300' : ''
                          }`}
                          title={`РЎРѕСЂС‚РёСЂРѕРІР°С‚СЊ: ${col.label}`}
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
                  {rowLink && <th className="table-header !w-9 !px-2" aria-label="РћС‚РєСЂС‹С‚СЊ" />}
                </tr>
              </thead>
              <tbody>
                {paged.map((row, i) => (
                  <tr
                    key={row.id ?? i}
                    onClick={() => rowLink && navigate(rowLink(row))}
                    className={`table-row-striped transition-colors hover:bg-brand-50/40 dark:hover:bg-brand-500/[0.06] ${
                      rowLink ? 'cursor-pointer' : ''
                    }`}
                  >
                    {columns.map((col) => {
                      const raw = row[col.key];
                      const content = col.render ? col.render(raw, row) : isEmpty(raw) ? 'вЂ”' : String(raw);
                      const isTitle = titleColumn && col.key === titleColumn.key;
                      return (
                        <td key={String(col.key)} className="table-cell !px-2.5 !py-2.5">
                          {isTitle && row.department && !hasDeptColumn && (
                            <span className="mb-1 inline-flex max-w-full truncate rounded-md bg-ink-100 dark:bg-ink-800 px-1.5 py-0.5 text-[10px] font-semibold text-ink-500 dark:text-ink-300">
                              {row.department}
                            </span>
                          )}
                          {col.render ? (
                            <div className="break-words leading-snug">{content}</div>
                          ) : (
                            <div
                              className={`line-clamp-2 break-words leading-snug ${
                                isEmpty(raw) ? 'text-ink-300 dark:text-ink-600' : ''
                              }`}
                              title={isEmpty(raw) ? undefined : String(raw)}
                            >
                              {content}
                            </div>
                          )}
                        </td>
                      );
                    })}
                    {rowLink && (
                      <td className="table-cell !px-2 text-center">
                        <Link
                          to={rowLink(row)}
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-ink-400 transition-all hover:bg-brand-50 hover:text-brand-600 dark:hover:bg-brand-500/10 dark:hover:text-rose-300"
                          aria-label="РћС‚РєСЂС‹С‚СЊ Р·Р°РїРёСЃСЊ"
                        >
                          <ArrowRight className="h-4 w-4" />
                        </Link>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile / tablet card list */}
          <div className="divide-y divide-ink-100 dark:divide-ink-800/60 lg:hidden">
            {paged.map((row, i) => {
              const rowKey = String(row.id ?? `${currentPage}-${i}`);
              const visibleCols = columns.filter((c) => {
                if (titleColumn && c.key === titleColumn.key) return false;
                if (c.key === 'row_index') return false;
                return true;
              });
              const showAll = expanded[rowKey];
              const picked = showAll ? visibleCols : visibleCols.filter((c) => !isEmpty(row[c.key])).slice(0, 4);
              const titleText = titleColumn ? row[titleColumn.key] : null;
              return (
                <div
                  key={rowKey}
                  onClick={() => rowLink && navigate(rowLink(row))}
                  className={`p-4 transition-colors active:bg-brand-50/50 dark:active:bg-brand-500/[0.06] ${
                    rowLink ? 'cursor-pointer' : ''
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-7 min-w-7 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 px-1.5 text-[11px] font-bold text-white shadow-sm">
                      {row.row_index != null ? `в„–${row.row_index}` : i + 1}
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
                            ? 'Р‘РµР· РЅР°Р·РІР°РЅРёСЏ'
                            : String(titleText)
                          : `Р—Р°РїРёСЃСЊ в„– ${row.row_index ?? (currentPage - 1) * pageSize + i + 1}`}
                      </p>
                      {picked.length > 0 && (
                        <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                          {picked.map((c) => (
                            <div key={String(c.key)} className="min-w-0">
                              <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-ink-400 dark:text-ink-500">
                                {c.label}
                              </dt>
                              <dd className="line-clamp-2 break-words text-[12px] text-ink-700 dark:text-ink-200">
                                {c.render ? c.render(row[c.key], row) : isEmpty(row[c.key]) ? 'вЂ”' : String(row[c.key])}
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
                          {showAll ? 'РЎРІРµСЂРЅСѓС‚СЊ' : 'РџРѕРєР°Р·Р°С‚СЊ РІСЃРµ РїРѕР»СЏ'}
                        </button>
                      )}
                    </div>
                    {rowLink && <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-ink-300" />}
                  </div>
                </div>
              );
            })}
          </div>

          {pager}
        </>
      )}
    </div>
  );
}

export default DataTable;

