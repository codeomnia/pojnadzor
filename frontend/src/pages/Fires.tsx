import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllByDepartment, pgrestInList } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { textOrNull } from '@/components/RowDetail';
import { useDepartmentFilter } from '@/hooks/useFilterParams';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { ShieldAlert, Flame, Plus, Users, RotateCcw, Columns3, Rows3, Search, X } from 'lucide-react';
import { canEditData, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

const FULL_COLUMNS = [
  { key: 'row_index', label: '№ п/п' },
  { key: 'fire_card_number', label: '№ карточки' },
  { key: 'fire_date', label: 'Дата пожара' },
  { key: 'fire_time', label: 'Время' },
  { key: 'settlement', label: 'Насел. пункт' },
  { key: 'address', label: 'Адрес' },
  { key: 'owner', label: 'Собственник' },
  { key: 'object', label: 'Объект пожара' },
  { key: 'cause', label: 'Причина' },
  { key: 'damage_amount', label: 'Ущерб руб.' },
  { key: 'guilty_person', label: 'Виновное лицо' },
  {
    key: 'injured',
    label: 'Травмы',
    render: (v: any) =>
      v ? (
        <span title={String(v)} className="line-clamp-1 max-w-[150px] rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          {String(v)}
        </span>
      ) : (
        <span className="text-ink-300 dark:text-ink-600">—</span>
      ),
  },
  {
    key: 'deceased',
    label: 'Погибшие',
    render: (v: any) =>
      v ? (
        <span title={String(v)} className="line-clamp-1 max-w-[150px] rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300">
          {String(v)}
        </span>
      ) : (
        <span className="text-ink-300 dark:text-ink-600">—</span>
      ),
  },
];

const COMPACT_COLUMNS = [
  { key: 'row_index', label: '№', width: 4 },
  { key: 'fire_date', label: 'Дата / время', width: 9, render: (_: any, row: any) => (
    <div className="leading-snug"><div className="font-medium">{row.fire_date || '—'}</div><div className="text-[11px] text-ink-500">{row.fire_time || ''}</div></div>
  ) },
  { key: 'settlement', label: 'Нас. пункт / адрес', width: 20, render: (_: any, row: any) => (
    <div className="space-y-0.5 text-left"><div className="font-semibold text-ink-900 dark:text-white line-clamp-2">{row.settlement || '—'}</div><div className="text-[11px] text-ink-500 dark:text-ink-400 line-clamp-2">{row.address || ''}</div></div>
  ) },
  { key: 'object', label: 'Объект / собственник', width: 18, render: (_: any, row: any) => (
    <div className="space-y-0.5 text-left"><div className="line-clamp-2">{row.object || '—'}</div><div className="text-[11px] text-ink-500 dark:text-ink-400 line-clamp-1">{row.owner || ''}</div></div>
  ) },
  { key: 'cause', label: 'Причина', width: 14, render: (v: any) => <div className="line-clamp-2 text-left">{v || '—'}</div> },
  { key: 'damage_amount', label: 'Ущерб, руб.', width: 8, render: (v: any) => v ? Number(v).toLocaleString('ru-RU') : <span className="text-ink-400">—</span> },
  { key: 'deceased', label: 'Пострад./погибшие', width: 10, render: (_: any, row: any) => {
    const inj = row.injured; const dec = row.deceased;
    if (!inj && !dec) return <span className="text-ink-400">—</span>;
    return <div className="space-y-1 text-[11px]">{inj ? <div className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">Травмы: {String(inj)}</div> : null}{dec ? <div className="rounded bg-red-50 px-1.5 py-0.5 text-red-700 dark:bg-red-500/10 dark:text-red-300">Погибшие: {String(dec)}</div> : null}</div>;
  } },
];

export function FiresPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useDepartmentFilter();
  const [searchParams, setSearchParams] = useSearchParams();
  const [q, setQ] = useState(() => searchParams.get('q') ?? '');
  const [yearFilter, setYearFilter] = useState(() => searchParams.get('year') ?? '');
  const [monthFilter, setMonthFilter] = useState(() => searchParams.get('month') ?? '');
  const [objectFilter, setObjectFilter] = useState(() => searchParams.get('object') ?? '');
  const [causeFilter, setCauseFilter] = useState(() => searchParams.get('cause') ?? '');
  const [tableView, setTableView] = useState<'compact' | 'full'>('compact');
  const navigate = useNavigate();
  const { profile } = useAuth();
  const canEdit = canEditData(profile?.role as UserRole | undefined);

  const setParam = (key: string, value: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  };

  useEffect(() => {
    loadData();
  }, [deptFilter]);

  async function loadData() {
    setLoading(true);
    try {
      // Параллельная загрузка по подразделениям без глубокой OFFSET-пагинации.
      const rows = await fetchAllByDepartment<any>(
        ({ department, onlyNullDepartment, excludeDepartments }) => {
          let query = supabase
            .from('fires')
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
      setData(rows);
    } catch (error) {
      console.error(error);
      setData([]);
    }
    setLoading(false);
  }

  const yearOf = (row: any) => {
    const s = String(row.fire_date ?? '').slice(0, 4);
    return /^\d{4}$/.test(s) ? s : '';
  };
  const monthKey = (row: any) => {
    const s = String(row.fire_date ?? '').slice(0, 7);
    const m = s.match(/^(\d{4})-(\d{2})$/);
    return m ? `${m[2]}.${m[1]}` : '';
  };

  const yearOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data) { const y = yearOf(r); if (y) counts.set(y, (counts.get(y) ?? 0) + 1); }
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [data]);
  const monthOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data) {
      const y = yearOf(r); const mk = monthKey(r);
      if (!mk) continue;
      if (yearFilter && y !== yearFilter) continue;
      counts.set(mk, (counts.get(mk) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => {
      const [ma, ya] = a[0].split('.'); const [mb, yb] = b[0].split('.');
      return `${ya}-${ma}`.localeCompare(`${yb}-${mb}`);
    });
  }, [data, yearFilter]);
  const objectOptions = useMemo(() => Array.from(new Set(data.map((r) => String(r.object ?? '').trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ru')), [data]);
  const causeOptions = useMemo(() => Array.from(new Set(data.map((r) => String(r.cause ?? '').trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ru')), [data]);

  const filtered = useMemo(() => {
    return data.filter((d) => {
      if (deptFilter !== 'Все' && d.department !== deptFilter) return false;
      const query = q.trim().toLowerCase();
      if (query) {
        const hay = `${d.settlement ?? ''} ${d.address ?? ''} ${d.owner ?? ''} ${d.object ?? ''} ${d.cause ?? ''} ${d.guilty_person ?? ''} ${d.decision ?? ''}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (yearFilter && yearOf(d) !== yearFilter) return false;
      if (monthFilter && monthKey(d) !== monthFilter) return false;
      if (objectFilter && String(d.object ?? '').trim() !== objectFilter) return false;
      if (causeFilter && String(d.cause ?? '').trim() !== causeFilter) return false;
      return true;
    });
  }, [data, deptFilter, q, yearFilter, monthFilter, objectFilter, causeFilter]);

  const victims = filtered.filter((d) => d.injured || d.deceased).length;
  const totalDamage = filtered.reduce((sum, d) => sum + (Number(d.damage_amount) || 0), 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Пожары"
        subtitle="Картотека пожаров, ущерба и принятых решений"
        icon={ShieldAlert}
        tone="from-rose-500 to-red-600"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input value={q} onChange={(e) => { setQ(e.target.value); setParam('q', e.target.value); }} placeholder="Поиск: адрес, объект, причина…" className="input-field !py-2 pl-9 pr-8 text-[13px] w-64" />
          {q && <button type="button" onClick={() => { setQ(''); setParam('q', ''); }} className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-ink-400 hover:text-ink-700 dark:hover:text-ink-200" aria-label="Очистить поиск"><X className="h-4 w-4" /></button>}
        </div>
        <select value={yearFilter} onChange={(e) => { const v = e.target.value; setYearFilter(v); setParam('year', v); if (v && monthFilter && !monthFilter.endsWith(`.${v}`)) { setMonthFilter(''); setParam('month', ''); } }} className="input-field select-field w-32" title="Год">
          <option value="">Все годы</option>
          {yearOptions.map(([v,c]) => <option key={v} value={v}>{v} ({c})</option>)}
        </select>
        <select value={monthFilter} onChange={(e) => { setMonthFilter(e.target.value); setParam('month', e.target.value); }} className="input-field select-field w-40" title="Месяц">
          <option value="">Все месяцы</option>
          {monthOptions.map(([v,c]) => <option key={v} value={v}>{v} ({c})</option>)}
        </select>
        <select value={objectFilter} onChange={(e) => { setObjectFilter(e.target.value); setParam('object', e.target.value); }} className="input-field select-field w-52" title="Объект пожара">
          <option value="">Все объекты</option>
          {objectOptions.map((v) => <option key={v} value={v}>{v.length > 60 ? v.slice(0, 60) + '…' : v}</option>)}
        </select>
        <select value={causeFilter} onChange={(e) => { setCauseFilter(e.target.value); setParam('cause', e.target.value); }} className="input-field select-field w-52" title="Причина">
          <option value="">Все причины</option>
          {causeOptions.map((v) => <option key={v} value={v}>{v.length > 60 ? v.slice(0, 60) + '…' : v}</option>)}
        </select>
        <div className="inline-flex shrink-0 rounded-xl border border-ink-200 bg-ink-50 p-0.5 dark:border-ink-700 dark:bg-ink-800/60">
          <button type="button" onClick={() => setTableView('compact')} aria-pressed={tableView === 'compact'} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${tableView === 'compact' ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white' : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'}`}><Rows3 className="h-3.5 w-3.5" /> Кратко</button>
          <button type="button" onClick={() => setTableView('full')} aria-pressed={tableView === 'full'} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${tableView === 'full' ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white' : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'}`}><Columns3 className="h-3.5 w-3.5" /> Полностью</button>
        </div>
        <Link to="/fire-stats" className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-ink-200 dark:border-ink-800 bg-white/80 dark:bg-ink-900/60 px-3 text-[12px] font-semibold text-ink-700 dark:text-ink-200 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors">Статистика</Link>
        {canEdit && (
          <Button onClick={() => navigate('/fires/new')} variant="default">
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего пожаров" value={filtered.length} icon={Flame} color="red" />
        <StatCard
          title="Общий ущерб (руб.)"
          value={totalDamage.toLocaleString('ru-RU')}
          icon={RotateCcw}
          color="yellow"
        />
        <StatCard title="С пострадавшими" value={victims} icon={Users} color="red" />
        <StatCard
          title="С установленной причиной"
          value={filtered.filter((d) => d.cause).length}
          icon={ShieldAlert}
          color="green"
        />
      </div>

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
          columns={tableView === 'compact' ? COMPACT_COLUMNS : FULL_COLUMNS}
          data={filtered}
          exportFilename="fires"
          showExport
          rowLink={(row) => `/fires/${row.id}`}
          tableMinWidth={tableView === 'full' ? 1320 : undefined}
          hideSearch
          detailFields={(row) => [
            { label: 'Получили травмы (Ф.И.О., г.р., статус)', value: textOrNull(row.injured), tone: 'warning' },
            { label: 'Сведения о погибших (Ф.И.О., г.р., статус)', value: textOrNull(row.deceased), tone: 'danger' },
            { label: 'Принятое решение по пожару (УД / отказ / №)', value: textOrNull(row.decision), full: true },
            { label: 'Принятые меры, возмещение ущерба', value: textOrNull(row.measures), full: true },
            { label: 'Примечание', value: textOrNull(row.notes), full: true },
          ]}
          emptyMessage="Записей не найдено"
        />
      )}
    </div>
  );
}
