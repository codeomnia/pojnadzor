import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllByDepartment, pgrestInList } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { textOrNull } from '@/components/RowDetail';
import { useDepartmentFilter } from '@/hooks/useFilterParams';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { AlertTriangle, Flame, Plus, Users, Ruler, Columns3, Rows3 } from 'lucide-react';
import { canEditData, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

const FULL_COLUMNS = [
  { key: 'row_index', label: '№ п/п' },
  { key: 'ignition_date', label: 'Дата возгорания' },
  { key: 'settlement', label: 'Насел. пункт' },
  { key: 'address', label: 'Адрес' },
  { key: 'owner', label: 'Собственник' },
  { key: 'object', label: 'Объект возгорания' },
  { key: 'area_sqm', label: 'Площадь м²' },
  { key: 'cause', label: 'Причина' },
  { key: 'guilty_person', label: 'Виновное лицо' },
];
const COMPACT_COLUMNS = [
  { key: 'row_index', label: '№', width: 4 },
  { key: 'ignition_date', label: 'Дата', width: 8 },
  { key: 'settlement', label: 'Нас. пункт / адрес', width: 22, render: (_: any, row: any) => (
    <div className="space-y-0.5 text-left"><div className="font-semibold text-ink-900 dark:text-white line-clamp-2">{row.settlement || '—'}</div><div className="text-[11px] text-ink-500 dark:text-ink-400 line-clamp-2">{row.address || ''}</div></div>
  ) },
  { key: 'object', label: 'Объект / собственник', width: 20, render: (_: any, row: any) => (
    <div className="space-y-0.5 text-left"><div className="line-clamp-2">{row.object || '—'}</div><div className="text-[11px] text-ink-500 dark:text-ink-400 line-clamp-1">{row.owner || ''}</div></div>
  ) },
  { key: 'area_sqm', label: 'Площадь м²', width: 7 },
  { key: 'cause', label: 'Причина', width: 16, render: (v: any) => <div className="line-clamp-2 text-left">{v || '—'}</div> },
  { key: 'guilty_person', label: 'Виновное лицо', width: 14, render: (v: any) => <div className="line-clamp-2">{v || '—'}</div> },
];

export function IgnitionsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useDepartmentFilter();
  const [tableView, setTableView] = useState<'compact' | 'full'>('compact');
  const navigate = useNavigate();
  const { profile } = useAuth();
  const canEdit = canEditData(profile?.role as UserRole | undefined);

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
            .from('ignitions')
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

  const filtered = deptFilter === 'Все' ? data : data.filter((d) => d.department === deptFilter);
  const totalArea = filtered.reduce((sum, d) => sum + (Number(d.area_sqm) || 0), 0);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Возгорания"
        subtitle="Картотека возгораний и принятых решений"
        icon={AlertTriangle}
        tone="from-amber-500 to-orange-500"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <div className="inline-flex shrink-0 rounded-xl border border-ink-200 bg-ink-50 p-0.5 dark:border-ink-700 dark:bg-ink-800/60">
          <button type="button" onClick={() => setTableView('compact')} aria-pressed={tableView === 'compact'} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${tableView === 'compact' ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white' : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'}`}><Rows3 className="h-3.5 w-3.5" /> Кратко</button>
          <button type="button" onClick={() => setTableView('full')} aria-pressed={tableView === 'full'} className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12px] font-bold transition-colors ${tableView === 'full' ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white' : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'}`}><Columns3 className="h-3.5 w-3.5" /> Полностью</button>
        </div>
        {canEdit && (
          <Button onClick={() => navigate('/ignitions/new')} variant="default">
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего возгораний" value={filtered.length} icon={Flame} color="yellow" />
        <StatCard
          title="Общая площадь, м²"
          value={totalArea.toLocaleString('ru-RU')}
          icon={Ruler}
          color="blue"
        />
        <StatCard
          title="С виновным лицом"
          value={filtered.filter((d) => d.guilty_person).length}
          icon={Users}
          color="green"
        />
        <StatCard
          title="С установленной причиной"
          value={filtered.filter((d) => d.cause).length}
          icon={AlertTriangle}
          color="yellow"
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
          exportFilename="ignitions"
          showExport
          rowLink={(row) => `/ignitions/${row.id}`}
          tableMinWidth={tableView === 'full' ? 1200 : undefined}
          syncUrlSearch
          detailFields={(row) => [
            { label: 'Принятое решение (дознание, проверка, решение, дата)', value: textOrNull(row.decision), full: true },
            { label: 'Примечание', value: textOrNull(row.notes), full: true },
          ]}
          emptyMessage="Записей не найдено"
        />
      )}
    </div>
  );
}
