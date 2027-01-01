import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { Building2, Landmark, Plus, AlertTriangle, Clock, ShieldCheck } from 'lucide-react';
import { canEditData, type Department, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';

type FilterValue = Department | 'Все';

const COLUMNS = [
  { key: 'row_index', label: '№ п/п' },
  { key: 'name', label: 'Наименование, юр. адрес' },
  { key: 'building_address', label: 'Адрес жилого дома' },
  { key: 'floors', label: 'Этажность' },
  { key: 'vmk_date', label: 'ВМК (дата)' },
  { key: 'prescription_deadline', label: 'Срок предписания' },
  { key: 'intensified_control_until', label: 'Усиленный контроль до' },
  { key: 'status', label: 'Статус' },
];

export function ApartmentBuildingsPage() {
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
      const rows = await fetchAllRows<any>(() => {
        let query = supabase
          .from('apartment_buildings')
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
        title="Многоэтажки"
        subtitle="Реестр многоквартирных домов и выявленных нарушений"
        icon={Landmark}
        tone="from-sky-500 to-cyan-500"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        {canEdit && (
          <Button onClick={() => navigate('/apartment-buildings/new')} variant="default">
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего зданий" value={filtered.length} icon={Building2} color="blue" />
        <StatCard
          title="На усиленном контроле"
          value={filtered.filter((d) => d.intensified_control_until).length}
          icon={Clock}
          color="yellow"
        />
        <StatCard
          title="Просроченные предписания"
          value={filtered.filter((d) => d.prescription_deadline && new Date(d.prescription_deadline) < new Date()).length}
          icon={AlertTriangle}
          color="red"
        />
        <StatCard
          title="Проверено ВМК"
          value={filtered.filter((d) => d.vmk_date).length}
          icon={ShieldCheck}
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
          exportFilename="apartment_buildings"
          showExport
          titleKey="building_address"
          rowLink={(row) => `/apartment-buildings/${row.id}`}
          emptyMessage="Записей не найдено"
        />
      )}
    </div>
  );
}
