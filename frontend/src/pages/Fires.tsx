import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllByDepartment, pgrestInList } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { RowDetail, textOrNull } from '@/components/RowDetail';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { ShieldAlert, Flame, Plus, Users, RotateCcw } from 'lucide-react';
import { canEditData, type Department, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

type FilterValue = Department | 'Все';

const COLUMNS = [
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
        <span
          title={String(v)}
          className="line-clamp-1 max-w-[150px] rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-500/10 dark:text-amber-300"
        >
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
        <span
          title={String(v)}
          className="line-clamp-1 max-w-[150px] rounded-md bg-red-50 px-1.5 py-0.5 text-[11px] font-semibold text-red-700 dark:bg-red-500/10 dark:text-red-300"
        >
          {String(v)}
        </span>
      ) : (
        <span className="text-ink-300 dark:text-ink-600">—</span>
      ),
  },
];

export function FiresPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<FilterValue>('Все');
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

  const filtered = deptFilter === 'Все' ? data : data.filter((d) => d.department === deptFilter);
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
          columns={COLUMNS}
          data={filtered}
          exportFilename="fires"
          showExport
          rowLink={(row) => `/fires/${row.id}`}
          tableMinWidth={1320}
          renderDetail={(row) => (
            <RowDetail
              fields={[
                { label: 'Получили травмы (Ф.И.О., г.р., статус)', value: textOrNull(row.injured), tone: 'warning' },
                { label: 'Сведения о погибших (Ф.И.О., г.р., статус)', value: textOrNull(row.deceased), tone: 'danger' },
                { label: 'Принятое решение по пожару (УД / отказ / №)', value: textOrNull(row.decision), full: true },
                { label: 'Принятые меры, возмещение ущерба', value: textOrNull(row.measures), full: true },
                { label: 'Примечание', value: textOrNull(row.notes), full: true },
              ]}
            />
          )}
          emptyMessage="Записей не найдено"
        />
      )}
    </div>
  );
}
