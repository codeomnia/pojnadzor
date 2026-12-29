import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { DataTable } from '@/components/DataTable';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { formatDate } from '@/types';
import { AlertTriangle, FileText, Plus, Users } from 'lucide-react';
import { Department } from '@/types';
import { Button } from '@/components/ui/button';

type FilterValue = Department | 'Все';

const COLUMNS = [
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

export function IgnitionsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<FilterValue>('Все');
  const navigate = useNavigate();

  useEffect(() => {
    loadData();
  }, [deptFilter]);

  async function loadData() {
    setLoading(true);
    let query = supabase.from('ignitions').select('*').order('row_index', { ascending: true });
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
          <h1 className="text-2xl font-bold text-gray-900">Возгорания</h1>
          <p className="text-sm text-gray-500">Картотека возгораний из выгрузки «Возгорания»</p>
        </div>
        <div className="flex items-center gap-2">
          <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
          <Button
            onClick={() => navigate('/ignitions/new')}
            variant="default"
          >
            <Plus className="h-4 w-4 mr-2" /> Добавить
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard title="Всего возгораний" value={filtered.length} icon={AlertTriangle} color="yellow" />
        <StatCard
          title="Общая площадь м²"
          value={filtered.reduce((sum, d) => sum + (Number(d.area_sqm) || 0), 0).toLocaleString('ru-RU')}
          icon={FileText}
        />
        <StatCard
          title="С виновным лицом"
          value={filtered.filter((d) => d.guilty_person).length}
          icon={Users}
          color="green"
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
          exportFilename="ignitions"
          showExport
          rowLink={(row) => `/ignitions/${row.id}`}
          emptyMessage="Записей не найдено"
        />
      </div>
    </div>
  );
}

