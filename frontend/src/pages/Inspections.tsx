import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAll';
import { StatCard, DepartmentFilter, ActDeadlineBadge } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { DataTable } from '@/components/DataTable';
import { addWorkingDays, formatDate, DEPARTMENTS } from '@/types';
import { Calendar, AlertTriangle, CheckCircle2, ShieldAlert, ClipboardCheck } from 'lucide-react';

type FilterValue = (typeof DEPARTMENTS)[number] | 'Все';

const ROW_LIMIT_DAYS = 10; // ст. 10: плановая — 10 раб. дней

export default function InspectionsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<FilterValue>('Все');

  useEffect(() => {
    loadData();
  }, [deptFilter]);

  async function loadData() {
    setLoading(true);
    try {
      // count: 'estimated' — быстро загружается, пагинация работает
      const rows = await fetchAllRows<any>(() => {
        let query = supabase
          .from('juridical_persons')
          .select('*')
          .order('department', { ascending: true })
          .order('row_index', { ascending: true })
          .order('id', { ascending: true });
        if (deptFilter !== 'Все') query = query.eq('department', deptFilter);
        return query;
      }, 1000, 'estimated');
      setData(rows);
    } catch (error) {
      console.error(error);
      setData([]);
    }
    setLoading(false);
  }

  const overdueCount = data.filter(
    (d) =>
      d.prescription_deadline &&
      new Date(d.prescription_deadline) < addWorkingDays(new Date(), 0) &&
      new Date(d.prescription_deadline) < new Date()
  ).length;

  const warningCount = data.filter((d) => {
    if (!d.prescription_deadline) return false;
    const deadline = addWorkingDays(new Date(d.prescription_deadline), ROW_LIMIT_DAYS);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    deadline.setHours(0, 0, 0, 0);
    const diff = (deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    return diff <= 2 && diff >= 0;
  }).length;

  const COLUMNS = [
    { key: 'row_index', label: '№ п/п' },
    {
      key: 'name',
      label: 'Наименование',
      render: (val: any, row: any) => (
        <Link
          to={`/juridical-persons/${row.id}`}
          onClick={(e) => e.stopPropagation()}
          className="font-medium text-brand-600 hover:underline dark:text-rose-300"
        >
          {val || '—'}
        </Link>
      ),
    },
    { key: 'department', label: 'Подразделение' },
    { key: 'control_case_zone', label: 'Зона' },
    { key: 'control_case_number', label: '№ дела' },
    {
      key: 'prescription_deadline',
      label: 'Срок предписания',
      render: (val: any) => formatDate(val) || '—',
    },
    {
      key: 'act_status',
      label: 'Статус акта (плановая)',
      render: (_: any, row: any) => {
        if (!row.prescription_deadline) return <span className="text-xs text-ink-400">—</span>;
        const deadline = addWorkingDays(new Date(row.prescription_deadline), ROW_LIMIT_DAYS);
        const isOverdue = new Date(deadline) < new Date();
        return <ActDeadlineBadge status={isOverdue ? 'overdue' : 'on_time'} />;
      },
    },
    {
      key: 'intensified_control_until',
      label: 'Усиленный контроль',
      render: (val: any) =>
        val ? (
          <span className="text-xs font-medium text-amber-600 dark:text-amber-300">
            до {formatDate(val)}
          </span>
        ) : (
          <span className="text-xs text-ink-400">—</span>
        ),
    },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Контроль проверок"
        subtitle="Соблюдение сроков по Закону ПМР · плановая проверка — акт до 10 рабочих дней"
        icon={ClipboardCheck}
        tone="from-violet-500 to-fuchsia-500"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего юр. лиц" value={data.length} icon={Calendar} color="blue" />
        <StatCard
          title="На усиленном контроле"
          value={data.filter((d) => d.intensified_control_until).length}
          icon={ShieldAlert}
          color="yellow"
        />
        <StatCard title="Акты — просрочено" value={overdueCount} icon={AlertTriangle} color="red" />
        <StatCard title="Акты — на контроле" value={warningCount} icon={CheckCircle2} color="green" />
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
          columns={COLUMNS as any}
          data={data}
          exportFilename="inspections"
          showExport
          rowLink={(row) => `/juridical-persons/${row.id}`}
          emptyMessage="Записей не найдено"
        />
      )}

      <p className="text-center text-[11px] text-ink-400 dark:text-ink-500">
        ст. 10: плановая проверка — акт оформляется до {ROW_LIMIT_DAYS} рабочих дней
      </p>
    </div>
  );
}
