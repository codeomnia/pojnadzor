import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { DataTable } from '@/components/DataTable';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { formatDateTime } from '@/types';
import { ShieldAlert, FileText, Plus, Users, AlertTriangle } from 'lucide-react';
import { Department } from '@/types';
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

  useEffect(() => {
    loadData();
  }, [deptFilter]);

  async function loadData() {
    setLoading(true);
    let query = supabase.from('fires').select('*').order('row_index', { ascending: true });
    if (deptFilter !== 'Все') query = query.eq('department', deptFilter);
    const { data: rows } = await query;
    setData(rows ?? []);
    setLoading(false);
  }

  const filtered = deptFilter === 'Все' ? data : data.filter((d) => d.department === deptFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Пожары</h1>
          <p className="text-sm text-gray-500">Картотека пожаров из выгрузки «Пожары»</p>
        </div>
        <div className="flex items-center gap-2">
          <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
          <Button
            onClick={() => navigate('/fires/new')}
            variant="default"
          >
            <Plus className="h-4 w-4 mr-2" /> Добавить
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard title="Всего пожаров" value={filtered.length} icon={ShieldAlert} color="red" />
        <StatCard
          title="Общий ущерб (руб.)"
          value={filtered.reduce((sum, d) => sum + (Number(d.damage_amount) || 0), 0).toLocaleString('ru-RU')}
          icon={FileText}
        />
        <StatCard
          title="С пострадавшими"
          value={filtered.filter((d) => d.injured || d.deceased).length}
          icon={Users}
          color="red"
        />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 bg-gray-50 p-4">
          <span className="text-sm text-gray-500">Показано записей: {filtered.length}</span>
        </div>
        <DataTable
          title=""
          columns={COLUMNS}
          data={filtered}
          exportFilename="fires"
          showExport
          rowLink={(row) => `/fires/${row.id}`}
          emptyMessage="Записей не найдено"
        />
      </div>
    </div>
  );
}

