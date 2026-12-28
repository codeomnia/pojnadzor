import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { DataTable } from '@/components/DataTable';
import {
  StatCard,
  DepartmentFilter,
  ActDeadlineBadge,
} from '@/components/layout';
import { Button } from '@/components/ui/button';
import { formatDate, DEPARTMENTS, type Department } from '@/types';
import { FileText, Search, Plus, AlertTriangle } from 'lucide-react';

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
    let query = supabase
      .from('juridical_persons')
      .select('*')
      .order('row_index', { ascending: true });

    if (deptFilter !== 'Все') {
      query = query.eq('department', deptFilter);
    }

    const { data: rows, error } = await query;
    if (error) {
      console.error(error);
      setData([]);
    } else {
      setData(rows ?? []);
    }
    setLoading(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex gap-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-8 w-24 animate-pulse rounded bg-gray-200" />
          ))}
        </div>
      </div>
    );
  }

  const filtered = deptFilter === 'Все' ? data : data.filter((d) => d.department === deptFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Юр. лица и ИП</h1>
          <p className="text-sm text-gray-500">
            Реестр юридических лиц и индивидуальных предпринимателей из выгрузки «Юр. лица»
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
          <Button
            onClick={() => navigate('/juridical-persons/new')}
            variant="default"
          >
            <Plus className="h-4 w-4 mr-2" /> Добавить
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard
          title="Всего записей"
          value={filtered.length}
          icon={FileText}
        />
        <StatCard
          title="С нарушениями"
          value={filtered.filter((d) => (d.violations_found ?? 0) > 0).length}
          icon={AlertTriangle}
          color="red"
        />
        <StatCard
          title="На усиленном контроле"
          value={filtered.filter((d) => d.intensified_control_until).length}
          icon={ShieldIcon}
          color="yellow"
        />
        <StatCard
          title="Просроченные акты"
          value={filtered.filter((d) => d.prescription_deadline && new Date(d.prescription_deadline) < new Date()).length}
          icon={ClockIcon}
          color="red"
        />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 bg-gray-50 p-4">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-gray-400" />
            <span className="text-sm text-gray-500">
              Показано записей: {filtered.length} из {data.length}
            </span>
          </div>
        </div>
        <DataTable
          title=""
          columns={COLUMNS}
          data={filtered}
          exportFilename="juridical_persons"
          showExport
          rowLink={(row) => `/juridical-persons/${row.id}`}
          emptyMessage='Записей не найдено'
        />
      </div>
    </div>
  );
}

function ShieldIcon() {
  return (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}
