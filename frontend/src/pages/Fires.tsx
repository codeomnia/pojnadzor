import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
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
      // count: 'estimated' — быстро загружается, пагинация работает
      const rows = await fetchAllRows<any>(() => {
        let query = supabase
          .from('fires')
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
          emptyMessage="Записей не найдено"
        />
      )}
    </div>
  );
}
