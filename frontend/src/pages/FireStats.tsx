import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllByDepartment, pgrestInList } from '@/lib/fetchAll';
import { useDepartmentFilter } from '@/hooks/useFilterParams';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { DataTable } from '@/components/DataTable';
import { ShieldAlert, Flame, AlertTriangle, Users, Ruler, Banknote } from 'lucide-react';

type Mode = 'fires' | 'ignitions';

function yearOf(date: unknown) {
  const s = String(date ?? '').slice(0, 4);
  return /^\d{4}$/.test(s) ? s : '';
}
function monthKey(date: unknown) {
  const s = String(date ?? '').slice(0, 7);
  const m = s.match(/^(\d{4})-(\d{2})$/);
  return m ? `${m[2]}.${m[1]}` : '';
}
function num(v: unknown) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
function hasText(v: unknown) {
  return String(v ?? '').trim().length > 0;
}

type Row = {
  key: string;
  label: string;
  count: number;
  damage: number;
  injured: number;
  deceased: number;
  area: number;
};

function aggregate(rows: any[], keyFn: (r: any) => string, labelFn?: (k: string) => string): Row[] {
  const map = new Map<string, Row>();
  for (const r of rows) {
    const key = keyFn(r) || 'Не указано';
    const cur = map.get(key) ?? { key, label: labelFn ? labelFn(key) : key, count: 0, damage: 0, injured: 0, deceased: 0, area: 0 };
    cur.count += 1;
    cur.damage += num(r.damage_amount);
    cur.injured += hasText(r.injured) ? 1 : 0;
    cur.deceased += hasText(r.deceased) ? 1 : 0;
    cur.area += num(r.area_sqm);
    map.set(key, cur);
  }
  return Array.from(map.values());
}

export function FireStatsPage() {
  const [mode, setMode] = useState<Mode>('fires');
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useDepartmentFilter();
  const [searchParams, setSearchParams] = useSearchParams();
  const [yearFilter, setYearFilter] = useState(() => searchParams.get('year') ?? '');
  const [monthFilter, setMonthFilter] = useState(() => searchParams.get('month') ?? '');
  const [objectFilter, setObjectFilter] = useState(() => searchParams.get('object') ?? '');
  const [causeFilter, setCauseFilter] = useState(() => searchParams.get('cause') ?? '');

  const setParam = (key: string, value: string) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  };

  useEffect(() => { load(); }, [mode, deptFilter]);

  async function load() {
    setLoading(true);
    try {
      const table = mode === 'fires' ? 'fires' : 'ignitions';
      const rows = await fetchAllByDepartment<any>(
        ({ department, onlyNullDepartment, excludeDepartments }) => {
          let query = supabase.from(table).select('*').order('row_index', { ascending: true }).order('id', { ascending: true });
          if (department) query = query.eq('department', department);
          if (onlyNullDepartment) query = query.is('department', null);
          if (excludeDepartments) query = query.not('department', 'in', pgrestInList(excludeDepartments));
          return query;
        },
        { department: deptFilter === 'Все' ? null : deptFilter }
      );
      setData(rows);
    } catch (e) {
      console.error(e);
      setData([]);
    } finally {
      setLoading(false);
    }
  }

  const dateField = mode === 'fires' ? 'fire_date' : 'ignition_date';

  const yearOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data) { const y = yearOf(r[dateField]); if (y) counts.set(y, (counts.get(y) ?? 0) + 1); }
    return Array.from(counts.entries()).sort((a,b)=>a[0].localeCompare(b[0]));
  }, [data, dateField]);

  const monthOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of data) {
      const y = yearOf(r[dateField]); const mk = monthKey(r[dateField]);
      if (!mk) continue;
      if (yearFilter && y !== yearFilter) continue;
      counts.set(mk, (counts.get(mk) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a,b)=>{
      const [ma,ya]=a[0].split('.'); const [mb,yb]=b[0].split('.');
      return `${ya}-${ma}`.localeCompare(`${yb}-${mb}`);
    });
  }, [data, dateField, yearFilter]);

  const objectOptions = useMemo(() => Array.from(new Set(data.map((r) => String(r.object ?? '').trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ru')), [data]);
  const causeOptions = useMemo(() => Array.from(new Set(data.map((r) => String(r.cause ?? '').trim()).filter(Boolean))).sort((a,b)=>a.localeCompare(b,'ru')), [data]);

  const filtered = useMemo(() => data.filter((r) => {
    const y = yearOf(r[dateField]); const mk = monthKey(r[dateField]);
    if (yearFilter && y !== yearFilter) return false;
    if (monthFilter && mk !== monthFilter) return false;
    if (objectFilter && String(r.object ?? '').trim() !== objectFilter) return false;
    if (causeFilter && String(r.cause ?? '').trim() !== causeFilter) return false;
    return true;
  }), [data, dateField, yearFilter, monthFilter, objectFilter, causeFilter]);

  const totals = useMemo(() => {
    const t = { count: filtered.length, damage: 0, injured: 0, deceased: 0, area: 0 };
    for (const r of filtered) {
      t.damage += num(r.damage_amount);
      t.injured += hasText(r.injured) ? 1 : 0;
      t.deceased += hasText(r.deceased) ? 1 : 0;
      t.area += num(r.area_sqm);
    }
    return t;
  }, [filtered]);

  const byYear = useMemo(() => aggregate(filtered, (r) => yearOf(r[dateField]) || 'Не указано').sort((a,b)=>a.key.localeCompare(b.key)), [filtered, dateField]);
  const byMonth = useMemo(() => aggregate(filtered, (r) => monthKey(r[dateField]) || 'Не указано').sort((a,b)=>{
    const [ma,ya]=a.key.split('.'); const [mb,yb]=b.key.split('.');
    if (ya && yb) return `${ya}-${ma}`.localeCompare(`${yb}-${mb}`);
    return a.key.localeCompare(b.key,'ru');
  }), [filtered, dateField]);
  const byCause = useMemo(() => aggregate(filtered, (r) => String(r.cause ?? '').trim() || 'Не указано').sort((a,b)=>b.count-a.count || b.damage-a.damage), [filtered]);
  const byObject = useMemo(() => aggregate(filtered, (r) => String(r.object ?? '').trim() || 'Не указано').sort((a,b)=>b.count-a.count || b.damage-a.damage), [filtered]);

  const commonCols = [
    { key: 'label', label: mode === 'fires' ? 'Группа' : 'Группа' },
    { key: 'count', label: 'Количество' },
    { key: 'damage', label: 'Ущерб, руб.', render: (v: any) => num(v).toLocaleString('ru-RU') },
    { key: 'injured', label: 'С травмами (записей)' },
    { key: 'deceased', label: 'С погибшими (записей)' },
    { key: 'area', label: 'Площадь, м²', render: (v: any) => num(v).toLocaleString('ru-RU') },
  ] as any;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Статистика пожаров / возгораний"
        subtitle="Своды по годам, месяцам, причинам и объектам"
        icon={mode === 'fires' ? ShieldAlert : AlertTriangle}
        tone={mode === 'fires' ? 'from-rose-500 to-red-600' : 'from-amber-500 to-orange-500'}
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <div className="inline-flex shrink-0 rounded-xl border border-ink-200 bg-ink-50 p-0.5 dark:border-ink-700 dark:bg-ink-800/60">
          <button type="button" onClick={() => setMode('fires')} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${mode==='fires'?'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white':'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'}`}><ShieldAlert className="h-3.5 w-3.5" /> Пожары</button>
          <button type="button" onClick={() => setMode('ignitions')} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${mode==='ignitions'?'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white':'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'}`}><Flame className="h-3.5 w-3.5" /> Возгорания</button>
        </div>
        <select value={yearFilter} onChange={(e)=>{ setYearFilter(e.target.value); setParam('year', e.target.value); if (e.target.value && monthFilter && !monthFilter.endsWith(`.${e.target.value}`)) { setMonthFilter(''); setParam('month',''); } }} className="input-field select-field w-32">
          <option value="">Все годы</option>
          {yearOptions.map(([v,c]) => <option key={v} value={v}>{v} ({c})</option>)}
        </select>
        <select value={monthFilter} onChange={(e)=>{ setMonthFilter(e.target.value); setParam('month', e.target.value); }} className="input-field select-field w-40">
          <option value="">Все месяцы</option>
          {monthOptions.map(([v,c]) => <option key={v} value={v}>{v} ({c})</option>)}
        </select>
        <select value={objectFilter} onChange={(e)=>{ setObjectFilter(e.target.value); setParam('object', e.target.value); }} className="input-field select-field w-52">
          <option value="">Все объекты</option>
          {objectOptions.map((v)=><option key={v} value={v}>{v.length>60?v.slice(0,60)+'…':v}</option>)}
        </select>
        <select value={causeFilter} onChange={(e)=>{ setCauseFilter(e.target.value); setParam('cause', e.target.value); }} className="input-field select-field w-52">
          <option value="">Все причины</option>
          {causeOptions.map((v)=><option key={v} value={v}>{v.length>60?v.slice(0,60)+'…':v}</option>)}
        </select>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5 stagger">
        <StatCard title={mode==='fires' ? 'Пожаров' : 'Возгораний'} value={totals.count} icon={mode==='fires'?ShieldAlert:Flame} color={mode==='fires'?'red':'yellow'} />
        <StatCard title="Ущерб, руб." value={totals.damage.toLocaleString('ru-RU')} icon={Banknote} color="yellow" />
        <StatCard title="С пострадавшими" value={totals.injured} icon={Users} color="red" />
        <StatCard title="С погибшими" value={totals.deceased} icon={AlertTriangle} color="red" />
        <StatCard title="Площадь, м²" value={totals.area.toLocaleString('ru-RU')} icon={Ruler} color="blue" />
      </div>

      {loading ? (
        <div className="card p-6"><div className="space-y-3">{[1,2,3,4].map(i=><div key={i} className="h-10 animate-pulse rounded-xl bg-ink-100 dark:bg-ink-800" />)}</div></div>
      ) : (
        <div className="space-y-4">
          <DataTable title="Свод по годам" columns={[{key:'label', label:'Год'}, ...commonCols.slice(1)] as any} data={byYear} exportFilename={`${mode}_stats_years`} showExport emptyMessage="Нет данных" />
          <DataTable title="Свод по месяцам" columns={[{key:'label', label:'Месяц'}, ...commonCols.slice(1)] as any} data={byMonth} exportFilename={`${mode}_stats_months`} showExport emptyMessage="Нет данных" />
          <DataTable title="Свод по причинам" columns={[{key:'label', label:'Причина'}, ...commonCols.slice(1)] as any} data={byCause} exportFilename={`${mode}_stats_causes`} showExport emptyMessage="Нет данных" />
          <DataTable title="Свод по объектам" columns={[{key:'label', label:'Объект'}, ...commonCols.slice(1)] as any} data={byObject} exportFilename={`${mode}_stats_objects`} showExport emptyMessage="Нет данных" />
        </div>
      )}
    </div>
  );
}

export default FireStatsPage;
