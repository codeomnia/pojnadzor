import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { DataTable } from '@/components/DataTable';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { formatDate } from '@/types';
import { FileText, Building2, Plus, AlertTriangle, Clock } from 'lucide-react';
import { Department } from '@/types';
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

  useEffect(() => {
    loadData();
  }, [deptFilter]);

  async function loadData() {
    setLoading(true);
    let query = supabase.from('apartment_buildings').select('*').order('row_index', { ascending: true });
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
          <h1 className="text-2xl font-bold text-gray-900">Многоэтажки</h1>
          <p className="text-sm text-gray-500">Реестр многоквартирных домов из выгрузки «Многоэтажки»</p>
        </div>
        <div className="flex items-center gap-2">
          <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
          <Button
            onClick={() => navigate('/apartment-buildings/new')}
            variant="default"
          >
            <Plus className="h-4 w-4 mr-2" /> Добавить
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard title="Всего зданий" value={filtered.length} icon={Building2} />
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
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 bg-gray-50 p-4">
          <span className="text-sm text-gray-500">Показано записей: {filtered.length}</span>
        </div>
        <DataTable
          title=""
          columns={COLUMNS}
          data={filtered}
          exportFilename="apartment_buildings"
          showExport
          rowLink={(row) => `/apartment-buildings/${row.id}`}
          emptyMessage="Записей не найдено"
        />
      </div>
    </div>
  );
}

