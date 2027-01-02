import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllByDepartment, pgrestInList } from '@/lib/fetchAll';
import { getPageCache, setPageCache } from '@/lib/pageCache';
import { DataTable } from '@/components/DataTable';
import { textOrNull } from '@/components/RowDetail';
import { useDepartmentFilter, useStatusFilterParam } from '@/hooks/useFilterParams';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { Building2, Landmark, Plus, AlertTriangle, AlertCircle, Filter, ShieldCheck, Search, Columns3, Rows3, X } from 'lucide-react';
import { canEditData, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { isMissingSchemaError, normalizeLegacyMultistory, MULTISTORY_TABLE } from '@/lib/multistory';
import { StatusCell } from '@/components/StatusCell';
import { StatusFilterChips, type StatusCounts } from '@/components/StatusFilterChips';
import { normalizeStatusCode, isEnhancedStageActive, getEnhancedStages, isOverdueAct } from '@/lib/deadlines';
import {
  STATUS_GROUPS,
  getRowStatusClass,
  getRecordStatusCode,
} from '@/lib/statuses';



function AnomalyBadge({ row }: { row: any }) {
  if (!row.has_data_anomaly) return <span className="text-ink-400">—</span>;
  return (
    <span
      title={row.anomaly_note || 'Данные требуют проверки'}
      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
    >
      <AlertTriangle className="h-3 w-3" /> Проверить
    </span>
  );
}

function formatRuDate(value: unknown): string {
  if (!value) return '—';
  const s = String(value).slice(0, 10);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s;
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}.${mm}.${d.getFullYear()}`;
}

function EnhancedSummary({ row }: { row: any }) {
  const stages = getEnhancedStages(row);
  const s1 = stages.stage1;
  const s2 = stages.stage2;
  if (!s1.active && !s2.active) {
    if (s1.inspectionValid || s2.inspectionValid) {
      return <span className="inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">проверка есть</span>;
    }
    return <span className="text-ink-400">—</span>;
  }
  const active = s2.active ? s2 : s1;
  const label = s2.active ? 'II' : 'I';
  const until = formatRuDate(active.until);
  const daysLeft = active.until
    ? Math.floor((new Date(active.until).setHours(0, 0, 0, 0) - new Date().setHours(0, 0, 0, 0)) / 86400000)
    : null;
  const tone = active.overdue
    ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30'
    : daysLeft != null && daysLeft <= 30
    ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:border-amber-500/30'
    : 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/10 dark:text-sky-200 dark:border-sky-500/30';
  return (
    <span className={`inline-flex flex-col items-center rounded-lg border px-2 py-1 text-[11px] font-semibold leading-tight ${tone}`}>
      <span>{label} этап</span>
      <span className="font-normal">до {until}</span>
    </span>
  );
}

function PrescriptionCell({ row }: { row: any }) {
  const v = row.prescription_due_date;
  if (!v) return <span className="text-ink-400">—</span>;
  const overdue = isOverdueAct(row);
  return (
    <span className={`inline-flex flex-col items-center gap-0.5 ${overdue ? 'text-red-700 dark:text-red-300' : 'text-ink-800 dark:text-ink-100'}`}>
      <span className="font-medium">{formatRuDate(v)}</span>
      {overdue && (
        <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 dark:bg-red-500/20 dark:text-red-300">
          просрочено
        </span>
      )}
    </span>
  );
}

export function ApartmentBuildingsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useDepartmentFilter();
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [statusFilter, setStatusFilter] = useStatusFilterParam();
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState(() => searchParams.get('q') ?? '');
  const [yearFilter, setYearFilter] = useState(() => searchParams.get('year') ?? '');
  const [monthYearFilter, setMonthYearFilter] = useState(() => searchParams.get('month') ?? '');
  const [tableView, setTableView] = useState<'compact' | 'full'>('compact');

  const updateQ = (v: string) => {
    setQ(v);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (v.trim()) next.set('q', v); else next.delete('q');
      return next;
    }, { replace: true });
  };
  const updateYear = (v: string) => {
    setYearFilter(v);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (v) next.set('year', v); else next.delete('year');
      if (v && monthYearFilter && !monthYearFilter.endsWith(`.${v}`)) { next.delete('month'); setMonthYearFilter(''); }
      return next;
    }, { replace: true });
  };
  const updateMonth = (v: string) => {
    setMonthYearFilter(v);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (v) next.set('month', v); else next.delete('month');
      return next;
    }, { replace: true });
  };
  const navigate = useNavigate();
  const { profile } = useAuth();
  const canEdit = canEditData(profile?.role as UserRole | undefined);

  useEffect(() => {
    loadData();
  }, [deptFilter, onlyAnomalies]);

  async function loadData() {
    const cacheKey = `mb:${deptFilter}:${onlyAnomalies ? 1 : 0}`;
    const cached = getPageCache<any[]>(cacheKey);
    if (cached) {
      setData(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    let rows: any[] = [];
    try {
      try {
        // Параллельная загрузка по подразделениям; count не запрашиваем.
        rows = await fetchAllByDepartment<any>(
          ({ department, onlyNullDepartment, excludeDepartments }) => {
            let query = supabase
              .from(MULTISTORY_TABLE)
              .select('*')
              .order('row_index', { ascending: true })
              .order('id', { ascending: true });
            if (department) query = query.eq('department', department);
            if (onlyNullDepartment) query = query.is('department', null);
            if (excludeDepartments) {
              query = query.not('department', 'in', pgrestInList(excludeDepartments));
            }
            if (onlyAnomalies) query = query.eq('has_data_anomaly', true);
            return query;
          },
          { department: deptFilter === 'Все' ? null : deptFilter }
        );
      } catch (err) {
        // Совместимость до применения supabase/schema.sql: читаем старую
        // таблицу apartment_buildings и приводим поля к каноническим.
        if (!isMissingSchemaError(err)) throw err;
        const legacyRows = await fetchAllByDepartment<any>(
          ({ department, onlyNullDepartment, excludeDepartments }) => {
            let query = supabase
              .from('apartment_buildings')
              .select('*')
              .order('row_index', { ascending: true })
              .order('id', { ascending: true });
            if (department) query = query.eq('department', department);
            if (onlyNullDepartment) query = query.is('department', null);
            if (excludeDepartments) {
              query = query.not('department', 'in', pgrestInList(excludeDepartments));
            }
            return query;
          },
          { department: deptFilter === 'Все' ? null : deptFilter }
        );
        rows = legacyRows.map(normalizeLegacyMultistory);
      }
      setData(rows);
      setPageCache(cacheKey, rows);
    } catch (error) {
      console.error(error);
      if (!cached) setData([]);
    } finally {
      setLoading(false);
    }
  }

  // Смена статуса прямо в таблице: оптимистичное обновление + сохранение в БД.
  const handleStatusChange = useCallback(async (row: any, value: string) => {
    const code = normalizeStatusCode(null, value);
    setData((prev) =>
      prev.map((r) =>
        r.id === row.id ? { ...r, status_raw: value, status_code: code } : r
      )
    );
    const { error } = await supabase
      .from(MULTISTORY_TABLE)
      .update({ status_raw: value, status_code: null })
      .eq('id', row.id);
    if (error) {
      setData((prev) => prev.map((r) => (r.id === row.id ? row : r)));
      throw error;
    }
  }, []);

  const yearOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of data) {
      const y = String(row.vmk_date ?? '').slice(0, 4);
      if (/^\d{4}$/.test(y)) counts.set(y, (counts.get(y) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [data]);

  const monthOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of data) {
      const raw = String(row.vmk_date ?? '').slice(0, 10);
      const m = raw.match(/^(\d{4})-(\d{2})/);
      if (!m) continue;
      if (yearFilter && m[1] !== yearFilter) continue;
      const key = `${m[2]}.${m[1]}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => {
      const [ma, ya] = a[0].split('.');
      const [mb, yb] = b[0].split('.');
      return `${ya}-${ma}`.localeCompare(`${yb}-${mb}`);
    });
  }, [data, yearFilter]);

  const filtered = useMemo(() => {
    return data.filter((d) => {
      if (deptFilter !== 'Все' && d.department !== deptFilter) return false;
      if (onlyAnomalies && d.has_data_anomaly !== true) return false;
      const query = q.trim().toLowerCase();
      if (query) {
        const hay = `${d.building_address ?? ''} ${d.management_org_info ?? ''} ${d.department ?? ''} ${d.notes ?? ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      const vmk = String(d.vmk_date ?? '');
      if (yearFilter && !vmk.startsWith(yearFilter)) return false;
      const my = monthYearFilter.trim();
      if (my) {
        const [month, year] = my.split('.').map((s) => s.trim());
        const isoPrefix = month && year ? `${year}-${month.padStart(2, '0')}` : my;
        if (!vmk.startsWith(isoPrefix) && !vmk.includes(my)) return false;
      }
      return true;
    });
  }, [data, deptFilter, onlyAnomalies, q, yearFilter, monthYearFilter]);

  const statusCounts = useMemo<StatusCounts>(() => {
    const counts: StatusCounts = {
      all: filtered.length,
      resolved: 0,
      in_progress: 0,
      partially_resolved: 0,
      unknown: 0,
    };
    for (const d of filtered) counts[getRecordStatusCode(d)] += 1;
    return counts;
  }, [filtered]);

  const visibleRows = useMemo(
    () =>
      statusFilter === 'all'
        ? filtered
        : filtered.filter((d) => getRecordStatusCode(d) === statusFilter),
    [filtered, statusFilter]
  );

  const partialCount = statusCounts.partially_resolved;
  const anomalyCount = filtered.filter((d) => d.has_data_anomaly === true).length;
  const onEnhancedControl = filtered.filter((d) => isEnhancedStageActive(d)).length;

  const compactColumns = useMemo(
    () => [
      { key: 'row_index', label: '№', width: 5 },
      {
        key: 'building_address',
        label: 'Дом / управляющая организация',
        width: 30,
        render: (_val: any, row: any) => (
          <div className="space-y-0.5 text-left">
            <div className="font-semibold text-ink-900 dark:text-white line-clamp-2 leading-snug">
              {row.building_address || '—'}
            </div>
            {row.management_org_info && (
              <div className="text-[11px] text-ink-500 dark:text-ink-400 line-clamp-2 leading-snug">
                {row.management_org_info}
              </div>
            )}
          </div>
        ),
        exportValue: (row: any) => [row.building_address, row.management_org_info].filter(Boolean).join(' | '),
      },
      { key: 'floors_count', label: 'Этаж.', width: 5 },
      {
        key: 'vmk_date',
        label: 'ВМК / срок',
        width: 10,
        render: (_val: any, row: any) => (
          <div className="space-y-0.5 leading-snug">
            <div className="text-[11px] text-ink-500 dark:text-ink-400">ВМК: {formatRuDate(row.vmk_date)}</div>
            <div className="font-medium">{row.prescription_due_date ? <PrescriptionCell row={row} /> : <span className="text-ink-400">—</span>}</div>
          </div>
        ),
        exportValue: (row: any) => [row.vmk_date, row.prescription_due_date].filter(Boolean).join(' / '),
      },
      {
        key: 'enhanced_regime_1_until',
        label: 'Усиленный режим',
        width: 11,
        render: (_val: any, row: any) => <EnhancedSummary row={row} />,
        exportValue: (row: any) => {
          const s = getEnhancedStages(row);
          if (s.stage2.active) return `II до ${s.stage2.until ?? ''}`;
          if (s.stage1.active) return `I до ${s.stage1.until ?? ''}`;
          return '';
        },
      },
      {
        key: 'violations_found',
        label: 'Наруш. выя./уст.',
        width: 8,
        render: (_val: any, row: any) => {
          const f = row.violations_found;
          const fx = row.violations_resolved;
          if (f == null && fx == null) return <span className="text-ink-400">—</span>;
          return <span className="font-semibold tabular-nums">{f ?? '—'} / {fx ?? '—'}</span>;
        },
        exportValue: (row: any) => `${row.violations_found ?? ''}/${row.violations_resolved ?? ''}`,
      },
      {
        key: 'status_raw',
        label: 'Статус',
        width: 16,
        render: (_val: any, row: any) => (
          <StatusCell row={row} canEdit={canEdit} onSave={handleStatusChange} />
        ),
      },
      {
        key: 'has_data_anomaly',
        label: 'Данные',
        width: 7,
        render: (_val: any, row: any) => <AnomalyBadge row={row} />,
        exportValue: (row: any) =>
          row.has_data_anomaly ? `Проверить: ${row.anomaly_note || 'данные требуют проверки'}` : '—',
      },
    ],
    [canEdit, handleStatusChange]
  );

  const fullColumns = useMemo(
    () => [
      { key: 'row_index', label: '№ п/п' },
      { key: 'management_org_info', label: 'Наименование, юр. адрес' },
      { key: 'building_address', label: 'Адрес жилого дома' },
      { key: 'floors_count', label: 'Этажность' },
      { key: 'vmk_date', label: 'ВМК (дата)' },
      { key: 'violations_found', label: 'Выявлено наруш.' },
      { key: 'violations_resolved', label: 'Устранено наруш.' },
      { key: 'prescription_due_date', label: 'Срок предписания' },
      { key: 'unscheduled_prescription_check', label: 'Внеплан. проверка' },
      { key: 'enhanced_regime_1_until', label: 'I-перевод до' },
      { key: 'enhanced_regime_2_until', label: 'II-перевод до' },
      { key: 'enhanced_inspection_1_date', label: 'I-дата' },
      { key: 'enhanced_inspection_2_date', label: 'II-дата' },
      {
        key: 'status_raw',
        label: 'Статус',
        render: (_val: any, row: any) => (
          <StatusCell row={row} canEdit={canEdit} onSave={handleStatusChange} />
        ),
      },
      { key: 'notes', label: 'Примечание' },
      {
        key: 'has_data_anomaly',
        label: 'Данные',
        render: (_val: any, row: any) => <AnomalyBadge row={row} />,
        exportValue: (row: any) =>
          row.has_data_anomaly ? `Проверить: ${row.anomaly_note || 'данные требуют проверки'}` : '—',
      },
    ],
    [canEdit, handleStatusChange]
  );

  const columns = tableView === 'compact' ? compactColumns : fullColumns;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Многоэтажки"
        subtitle="Реестр многоквартирных домов, нарушений и сроков контроля"
        icon={Landmark}
        tone="from-sky-500 to-cyan-500"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={q}
            onChange={(e) => updateQ(e.target.value)}
            placeholder="Поиск: адрес, дом, организация…"
            className="input-field !py-2 pl-9 pr-8 text-[13px] w-64"
          />
          {q && (
            <button type="button" onClick={() => updateQ('')} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-ink-400 hover:text-ink-700 dark:hover:text-ink-200" aria-label="Очистить поиск">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <select
          value={yearFilter}
          onChange={(e) => updateYear(e.target.value)}
          className="input-field select-field w-36"
          title="Фильтр по году ВМК"
        >
          <option value="">Все годы</option>
          {yearOptions.map(([value, count]) => (
            <option key={value} value={value}>{value} ({count})</option>
          ))}
        </select>
        <select
          value={monthYearFilter}
          onChange={(e) => updateMonth(e.target.value)}
          className="input-field select-field w-48"
          title="Фильтр по месяцу/году ВМК"
        >
          <option value="">Все месяцы (ВМК)</option>
          {monthOptions.map(([value, count]) => (
            <option key={value} value={value}>
              {value} ({count})
            </option>
          ))}
        </select>
        <Button
          variant={onlyAnomalies ? 'default' : 'secondary'}
          onClick={() => setOnlyAnomalies((v) => !v)}
          title="Показать только записи с аномалиями данных (статус «устранено» при выявлено > устранено, структурные несостыковки и превышение 3-месячных сроков усиленного режима, нераспознанные даты)"
        >
          <Filter className="h-4 w-4" /> Требует проверки данных
        </Button>
        <div className="inline-flex shrink-0 rounded-xl border border-ink-200 bg-ink-50 p-0.5 dark:border-ink-700 dark:bg-ink-800/60">
          <button
            type="button"
            onClick={() => setTableView('compact')}
            aria-pressed={tableView === 'compact'}
            title="Краткий вид: ключевые колонки без прокрутки"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${
              tableView === 'compact'
                ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'
            }`}
          >
            <Rows3 className="h-3.5 w-3.5" /> Кратко
          </button>
          <button
            type="button"
            onClick={() => setTableView('full')}
            aria-pressed={tableView === 'full'}
            title="Полный вид: все колонки (с прокруткой)"
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${
              tableView === 'full'
                ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'
            }`}
          >
            <Columns3 className="h-3.5 w-3.5" /> Полностью
          </button>
        </div>
        {canEdit && (
          <Button onClick={() => navigate('/apartment-buildings/new')} variant="default">
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего зданий" value={filtered.length} icon={Building2} color="blue" />
        <StatCard
          title="Требует проверки данных"
          value={anomalyCount}
          icon={AlertTriangle}
          color="yellow"
        />
        <StatCard
          title="Активный усиленный режим"
          value={onEnhancedControl}
          icon={ShieldCheck}
          color="yellow"
        />
        <StatCard title="Устранено не полностью" value={partialCount} icon={AlertCircle} color="yellow" />
      </div>

      {!loading && (
        <StatusFilterChips value={statusFilter} onChange={setStatusFilter} counts={statusCounts} />
      )}

      {loading ? (
        <div className="card p-6">
          <div className="space-y-3">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-xl bg-ink-100 dark:bg-ink-800" />
            ))}
          </div>
        </div>
      ) : (
        <DataTable
          title=""
          columns={columns as any}
          data={visibleRows}
          exportFilename="multistory_buildings"
          showExport
          titleKey="building_address"
          rowLink={(row) => `/apartment-buildings/${row.id}`}
          rowClassName={getRowStatusClass}
          groupBy={getRecordStatusCode}
          groups={STATUS_GROUPS as any}
          defaultView="groups"
          tableMinWidth={tableView === 'full' ? 1720 : undefined}
          hideSearch
          detailFields={(row) => [
            { label: 'Адрес жилого дома', value: textOrNull(row.building_address), full: true },
            { label: 'Наименование, юр. адрес (управляющая организация)', value: textOrNull(row.management_org_info), full: true },
            { label: 'Этажность', value: textOrNull(row.floors_count) },
            { label: 'ВМК (дата)', value: textOrNull(row.vmk_date) },
            { label: 'Срок исполнения предписания', value: textOrNull(row.prescription_due_date) },
            { label: 'Внеплановая проверка исполнения предписания', value: textOrNull(row.unscheduled_prescription_check) },
            { label: 'Усиленный режим: I-перевод до', value: textOrNull(row.enhanced_regime_1_until) },
            { label: 'Проверка в усиленном режиме: I-дата', value: textOrNull(row.enhanced_inspection_1_date) },
            { label: 'Усиленный режим: II-перевод до', value: textOrNull(row.enhanced_regime_2_until) },
            { label: 'Проверка в усиленном режиме: II-дата', value: textOrNull(row.enhanced_inspection_2_date) },
            { label: 'Нарушения (выявлено / устранено)', value: textOrNull(
              row.violations_found != null || row.violations_resolved != null
                ? `${row.violations_found ?? '—'} / ${row.violations_resolved ?? '—'}`
                : null
            ) },
            { label: 'Статус (полная формулировка)', value: textOrNull(row.status_raw ?? row.status) },
            { label: 'Выявленные нарушения (полный текст)', value: textOrNull(row.violations_found), full: true, tone: 'danger' },
            { label: 'Устранённые нарушения (полный текст)', value: textOrNull(row.violations_resolved), full: true, tone: 'success' },
            { label: 'Примечание (инспектор, пометки)', value: textOrNull(row.notes), full: true },
          ]}
          emptyMessage={onlyAnomalies ? 'Записей, требующих проверки данных, не найдено' : 'Записей не найдено'}
        />
      )}
    </div>
  );
}
