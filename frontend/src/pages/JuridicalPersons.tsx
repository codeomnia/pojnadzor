import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { canEditData, type Department, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { getTrafficLight, TRAFFIC_LIGHT_META } from '@/lib/deadlines';
import { Building2, FileText, Plus, AlertTriangle, ShieldCheck, Clock, Filter } from 'lucide-react';

function TrafficLightBadge({ row }: { row: any }) {
  const result = useMemo(() => getTrafficLight(row), [row]);
  const meta = TRAFFIC_LIGHT_META[result.status];
  return (
    <span
      title={result.reasons.map((r) => r.message).join('\n') || meta.label}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.badgeClass}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
      {meta.label}
    </span>
  );
}

function AnomalyBadge({ row }: { row: any }) {
  if (!row.has_data_anomaly) return <span className="text-ink-400">—</span>;
  return (
    <span
      title={row.anomaly_note || 'Данные требуют проверки'}
      className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
    >
      <AlertTriangle className="h-3 w-3" /> Проверить
    </span>
  );
}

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
  {
    key: 'traffic_light',
    label: 'Светофор',
    render: (_val: any, row: any) => <TrafficLightBadge row={row} />,
    exportValue: (row: any) => {
      const result = useMemo(() => getTrafficLight(row), [row]);
      const meta = TRAFFIC_LIGHT_META[result.status];
      const reasons = result.reasons.map((r) => r.message).join('; ');
      return reasons ? `${meta.label}: ${reasons}` : meta.label;
    },
  },
  {
    key: 'has_data_anomaly',
    label: 'Данные',
    render: (_val: any, row: any) => <AnomalyBadge row={row} />,
    exportValue: (row: any) =>
      row.has_data_anomaly ? `Проверить: ${row.anomaly_note || 'данные требуют проверки'}` : '—',
  },
];

export function JuridicalPersonsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<Department | 'Все'>('Все');
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const navigate = useNavigate();
  const { profile } = useAuth();
  const canEdit = canEditData(profile?.role as UserRole | undefined);

  useEffect(() => {
    loadData();
  }, [deptFilter, onlyAnomalies]);

  async function loadData() {
    setLoading(true);
    try {
      // count: 'estimated' — статистика загружается в 10–100× быстрее,
      // пагинация работает корректно (totalPages может быть приблизительным)
      const rows = await fetchAllRows<any>(() => {
        let query = supabase
          .from('juridical_persons')
          .select('*')
          .order('department', { ascending: true })
          .order('row_index', { ascending: true })
          .order('id', { ascending: true });
        if (deptFilter !== 'Все') query = query.eq('department', deptFilter);
        if (onlyAnomalies) query = query.eq('has_data_anomaly', true);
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
  const redCount = useMemo(() => filtered.filter((d) => getTrafficLight(d).status === 'red').length, [filtered.length]);
  const anomalyCount = filtered.filter((d) => d.has_data_anomaly === true).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Юр. лица и ИП"
        subtitle="Реестр юридических лиц и индивидуальных предпринимателей"
        icon={Building2}
        tone="from-blue-500 to-indigo-600"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <Button
          variant={onlyAnomalies ? 'default' : 'secondary'}
          onClick={() => setOnlyAnomalies((v) => !v)}
          title="Показать только записи с аномалиями данных (status_code, II-перевод/II-дата без I)"
        >
          <Filter className="h-4 w-4" /> Требует проверки данных
        </Button>
        {canEdit && (
          <Button onClick={() => navigate('/juridical-persons/new')} variant="default">
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего записей" value={filtered.length} icon={FileText} color="blue" />
        <StatCard
          title="Требует проверки данных"
          value={anomalyCount}
          icon={AlertTriangle}
          color="yellow"
        />
        <StatCard
          title="На усиленном контроле"
          value={filtered.filter((d) => d.enhanced_regime_1_until || d.intensified_control_until).length}
          icon={ShieldCheck}
          color="yellow"
        />
        <StatCard
          title="Красная зона (светофор)"
          value={redCount}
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
          columns={COLUMNS as any}
          data={filtered}
          exportFilename="juridical_persons"
          showExport
          rowLink={(row) => `/juridical-persons/${row.id}`}
          emptyMessage={onlyAnomalies ? 'Записей, требующих проверки данных, не найдено' : 'Записей не найдено'}
        />
      )}
    </div>
  );
}
