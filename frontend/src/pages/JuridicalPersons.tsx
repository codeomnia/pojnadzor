import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { type Department } from '@/types';
import { Building2, FileText, Plus, AlertTriangle, ShieldCheck, Clock } from 'lucide-react';

const COLUMNS = [
  { key: 'row_index', label: '№ п/п' },
  { key: 'name', label: 'Наименование, адрес / ФИО ИП' },
  { key: 'object_name', label: 'Объект / адрес деятельности' },
  { key: 'planned_month_year', label: 'План (месяц, год)' },
  { key: 'control_case_raw', label: '№ контрольно-наблюд. дела' },
  { key: 'control_case_zone', label: 'Зона' },
  { key: 'plan_event_date', label: 'Плановая проверка (дата)' },
  { key: 'prescription_deadline', label: 'Срок предписания' },
  { key: 'violations_found', label: 'Наруш. выявлено' },
  { key: 'violations_fixed', label: 'Наруш. устранено' },
  { key: 'status', label: 'Статус' },
];

export function JuridicalPersonsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<Department | 'Все'>('Все');
  const navigate = useNavigate();

  useEffect(() => {
    loadData();
  }, [deptFilter]);

  async function loadData() {
    setLoading(true);
    try {
      const rows = await fetchAllRows<any>(() => {
        let query = supabase
          .from('juridical_persons')
          .select('*', { count: 'exact' })
          .order('department', { ascending: true })
          .order('row_index', { ascending: true })
          .order('id', { ascending: true });
        if (deptFilter !== 'Все') query = query.eq('department', deptFilter);
        return query;
      });
      setData(rows);
    } catch (error) {
      console.error(error);
      setData([]);
    }
    setLoading(false);
  }

  const filtered = deptFilter === 'Все' ? data : data.filter((d) => d.department === deptFilter);

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Юр. лица и ИП"
        subtitle="Реестр юридических лиц и индивидуальных предпринимателей"
        icon={Building2}
        tone="from-blue-500 to-indigo-600"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <Button onClick={() => navigate('/juridical-persons/new')} variant="default">
          <Plus className="h-4 w-4" /> Добавить
        </Button>
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего записей" value={filtered.length} icon={FileText} color="blue" />
        <StatCard
          title="С нарушениями"
          value={filtered.filter((d) => (d.violations_found ?? 0) > 0).length}
          icon={AlertTriangle}
          color="red"
        />
        <StatCard
          title="На усиленном контроле"
          value={filtered.filter((d) => d.intensified_control_until).length}
          icon={ShieldCheck}
          color="yellow"
        />
        <StatCard
          title="Просроченные акты"
          value={filtered.filter((d) => d.prescription_deadline && new Date(d.prescription_deadline) < new Date()).length}
          icon={Clock}
          color="red"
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
          exportFilename="juridical_persons"
          showExport
          rowLink={(row) => `/juridical-persons/${row.id}`}
          emptyMessage="Записей не найдено"
        />
      )}
    </div>
  );
}
