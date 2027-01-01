import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllRows } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { Building2, Landmark, Plus, AlertTriangle, Clock, Filter, ShieldCheck } from 'lucide-react';
import { canEditData, type Department, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { getTrafficLight, TRAFFIC_LIGHT_META } from '@/lib/deadlines';
import { isMissingSchemaError, normalizeLegacyMultistory, MULTISTORY_TABLE } from '@/lib/multistory';

type FilterValue = Department | 'Все';

function TrafficLightBadge({ row }: { row: any }) {
  const result = getTrafficLight(row);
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
  { key: 'management_org_info', label: 'Наименование, юр. адрес' },
  { key: 'building_address', label: 'Адрес жилого дома' },
  { key: 'floors_count', label: 'Этажность' },
  { key: 'vmk_date', label: 'ВМК (дата)' },
  { key: 'violations_found', label: 'Выявлено наруш.' },
  { key: 'violations_resolved', label: 'Устранено наруш.' },
  { key: 'prescription_due_date', label: 'Срок предписания' },
  { key: 'enhanced_regime_1_until', label: 'I-перевод до' },
  { key: 'enhanced_regime_2_until', label: 'II-перевод до' },
  { key: 'enhanced_inspection_1_date', label: 'I-дата' },
  { key: 'enhanced_inspection_2_date', label: 'II-дата' },
  { key: 'status_raw', label: 'Статус' },
  { key: 'notes', label: 'Примечание' },
  {
    key: 'traffic_light',
    label: 'Светофор',
    render: (_val: any, row: any) => <TrafficLightBadge row={row} />,
    exportValue: (row: any) => {
      const result = getTrafficLight(row);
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

export function ApartmentBuildingsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<FilterValue>('Все');
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const navigate = useNavigate();
  const { profile } = useAuth();
  const canEdit = canEditData(profile?.role as UserRole | undefined);

  useEffect(() => {
    loadData();
  }, [deptFilter, onlyAnomalies]);

  async function loadData() {
    setLoading(true);
    let rows: any[] = [];
    try {
      // count: 'estimated' — быстро загружается, пагинация работает
      try {
        rows = await fetchAllRows<any>(() => {
          let query = supabase
            .from(MULTISTORY_TABLE)
            .select('*')
            .order('department', { ascending: true })
            .order('row_index', { ascending: true })
            .order('id', { ascending: true });
          if (deptFilter !== 'Все') query = query.eq('department', deptFilter);
          if (onlyAnomalies) query = query.eq('has_data_anomaly', true);
          return query;
        }, 1000, 'estimated');
      } catch (err) {
        // Совместимость до применения supabase/schema.sql: читаем старую
        // таблицу apartment_buildings и приводим поля к каноническим.
        if (!isMissingSchemaError(err)) throw err;
        const legacyRows = await fetchAllRows<any>(() => {
          let query = supabase
            .from('apartment_buildings')
            .select('*')
            .order('department', { ascending: true })
            .order('row_index', { ascending: true })
            .order('id', { ascending: true });
          if (deptFilter !== 'Все') query = query.eq('department', deptFilter);
          return query;
        });
        rows = legacyRows.map(normalizeLegacyMultistory);
      }
      setData(rows);
    } catch (error) {
      console.error(error);
      setData([]);
    } finally {
      setLoading(false);
    }
  }

  const filtered = data.filter(
    (d) =>
      (deptFilter === 'Все' || d.department === deptFilter) &&
      (!onlyAnomalies || d.has_data_anomaly === true)
  );
  const redCount = filtered.filter((d) => getTrafficLight(d).status === 'red').length;
  const anomalyCount = filtered.filter((d) => d.has_data_anomaly === true).length;
  const onEnhancedControl = filtered.filter(
    (d) => d.enhanced_regime_1_until || d.enhanced_regime_2_until
  ).length;

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Многоэтажки"
        subtitle="Реестр многоквартирных домов, нарушений и сроков контроля"
        icon={Landmark}
        tone="from-sky-500 to-cyan-500"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <Button
          variant={onlyAnomalies ? 'default' : 'secondary'}
          onClick={() => setOnlyAnomalies((v) => !v)}
          title="Показать только записи с аномалиями данных (статус «устранено» при выявлено > устранено, II-перевод/II-дата без I, нераспознанные даты)"
        >
          <Filter className="h-4 w-4" /> Требует проверки данных
        </Button>
        {canEdit && (
          <Button onClick={() => navigate('/apartment-buildings/new')} variant="default">
            <Plus className="h-4 w-4" /> Добавить
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Всего зданий" value={filtered.length} icon={Building2} color="blue" />
        <StatCard
          title="Требует проверки данных"
          value={anomalyCount}
          icon={AlertTriangle}
          color="yellow"
        />
        <StatCard
          title="На усиленном контроле"
          value={onEnhancedControl}
          icon={ShieldCheck}
          color="yellow"
        />
        <StatCard title="Красная зона (светофор)" value={redCount} icon={Clock} color="red" />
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
          exportFilename="multistory_buildings"
          showExport
          titleKey="building_address"
          rowLink={(row) => `/apartment-buildings/${row.id}`}
          emptyMessage={onlyAnomalies ? 'Записей, требующих проверки данных, не найдено' : 'Записей не найдено'}
        />
      )}
    </div>
  );
}
