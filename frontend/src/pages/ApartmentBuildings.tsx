import { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { fetchAllByDepartment, pgrestInList } from '@/lib/fetchAll';
import { DataTable } from '@/components/DataTable';
import { textOrNull } from '@/components/RowDetail';
import { useDepartmentFilter, useStatusFilterParam } from '@/hooks/useFilterParams';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { Building2, Landmark, Plus, AlertTriangle, AlertCircle, Filter, ShieldCheck, Search } from 'lucide-react';
import { canEditData, type UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { isMissingSchemaError, normalizeLegacyMultistory, MULTISTORY_TABLE } from '@/lib/multistory';
import { StatusCell } from '@/components/StatusCell';
import { StatusFilterChips, type StatusCounts } from '@/components/StatusFilterChips';
import { normalizeStatusCode, isEnhancedStageActive } from '@/lib/deadlines';
import {
  STATUS_GROUPS,
  getRowStatusClass,
  getRecordStatusCode,
} from '@/lib/statuses';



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

export function ApartmentBuildingsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useDepartmentFilter();
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [statusFilter, setStatusFilter] = useStatusFilterParam();
  const [addressFilter, setAddressFilter] = useState('');
  const [monthYearFilter, setMonthYearFilter] = useState('');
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
      try {
        // Параллельная загрузка по подразделениям; count не запрашиваем.
        rows = await fetchAllByDepartment<any>(
          ({ department, onlyNullDepartment, excludeDepartments }) => {
            let query = supabase
              .from(MULTISTORY_TABLE)
              .select('*')
              .order('row_index', { ascending: true })
              .order('id', { ascending: true });
            if (department) query = query.eq('department', department);
            if (onlyNullDepartment) query = query.is('department', null);
            if (excludeDepartments) {
              query = query.not('department', 'in', pgrestInList(excludeDepartments));
            }
            if (onlyAnomalies) query = query.eq('has_data_anomaly', true);
            // Фильтр по адресу (адрес жилого дома / наименование юр-лица)
            const addrLower = (addressFilter || '').trim().toLowerCase();
            if (addrLower) {
              query = query.or(
                `building_address.ilike.%${addrLower}%,management_org_info.ilike.%${addrLower}%`
              );
            }
            // Фильтр по месяцу/году ВМК (vmk_date)
            const my = (monthYearFilter || '').trim();
            if (my) {
              // Нормируем формат: ожидаем "ММ.ГГГГ" или "ММ.ГГ"
              const normalized = my.replace(/\s*г\.$/, "").trim();
              const [month, year] = normalized.split(".").map(s => s.trim());
              if (month && year) {
                const start = `${year}-${month.padStart(2, '0')}-01`;
                const end = `${year}-${month.padStart(2, '0')}-31`;
                query = query.gte('vmk_date', start).lte('vmk_date', end);
              }
            }
            return query;
          },
          { department: deptFilter === 'Все' ? null : deptFilter }
        );
      } catch (err) {
        // Совместимость до применения supabase/schema.sql: читаем старую
        // таблицу apartment_buildings и приводим поля к каноническим.
        if (!isMissingSchemaError(err)) throw err;
        const legacyRows = await fetchAllByDepartment<any>(
          ({ department, onlyNullDepartment, excludeDepartments }) => {
            let query = supabase
              .from('apartment_buildings')
              .select('*')
              .order('row_index', { ascending: true })
              .order('id', { ascending: true });
            if (department) query = query.eq('department', department);
            if (onlyNullDepartment) query = query.is('department', null);
            if (excludeDepartments) {
              query = query.not('department', 'in', pgrestInList(excludeDepartments));
            }
            return query;
          },
          { department: deptFilter === 'Все' ? null : deptFilter }
        );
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

  // Смена статуса прямо в таблице: оптимистичное обновление + сохранение в БД.
  const handleStatusChange = useCallback(async (row: any, value: string) => {
    const code = normalizeStatusCode(null, value);
    setData((prev) =>
      prev.map((r) =>
        r.id === row.id ? { ...r, status_raw: value, status_code: code } : r
      )
    );
    const { error } = await supabase
      .from(MULTISTORY_TABLE)
      .update({ status_raw: value, status_code: null })
      .eq('id', row.id);
    if (error) {
      setData((prev) => prev.map((r) => (r.id === row.id ? row : r)));
      throw error;
    }
  }, []);

  const filtered = data.filter(
    (d) =>
      (deptFilter === 'Все' || d.department === deptFilter) &&
      (!onlyAnomalies || d.has_data_anomaly === true)
  );

  const statusCounts = useMemo<StatusCounts>(() => {
    const counts: StatusCounts = {
      all: filtered.length,
      resolved: 0,
      in_progress: 0,
      partially_resolved: 0,
      unknown: 0,
    };
    for (const d of filtered) counts[getRecordStatusCode(d)] += 1;
    return counts;
  }, [filtered]);

  const visibleRows = useMemo(
    () =>
      statusFilter === 'all'
        ? filtered
        : filtered.filter((d) => getRecordStatusCode(d) === statusFilter),
    [filtered, statusFilter]
  );

  const partialCount = statusCounts.partially_resolved;
  const anomalyCount = filtered.filter((d) => d.has_data_anomaly === true).length;
  const onEnhancedControl = filtered.filter((d) => isEnhancedStageActive(d)).length;

  const columns = useMemo(
    () => [
      { key: 'row_index', label: '№ п/п' },
      { key: 'management_org_info', label: 'Наименование, юр. адрес' },
      { key: 'building_address', label: 'Адрес жилого дома' },
      { key: 'floors_count', label: 'Этажность' },
      { key: 'vmk_date', label: 'ВМК (дата)' },
      { key: 'violations_found', label: 'Выявлено наруш.' },
      { key: 'violations_resolved', label: 'Устранено наруш.' },
      { key: 'prescription_due_date', label: 'Срок предписания' },
      { key: 'unscheduled_prescription_check', label: 'Внеплан. проверка' },
      { key: 'enhanced_regime_1_until', label: 'I-перевод до' },
      { key: 'enhanced_regime_2_until', label: 'II-перевод до' },
      { key: 'enhanced_inspection_1_date', label: 'I-дата' },
      { key: 'enhanced_inspection_2_date', label: 'II-дата' },
      {
        key: 'status_raw',
        label: 'Статус',
        render: (_val: any, row: any) => (
          <StatusCell row={row} canEdit={canEdit} onSave={handleStatusChange} />
        ),
      },
      { key: 'notes', label: 'Примечание' },
      {
        key: 'has_data_anomaly',
        label: 'Данные',
        render: (_val: any, row: any) => <AnomalyBadge row={row} />,
        exportValue: (row: any) =>
          row.has_data_anomaly ? `Проверить: ${row.anomaly_note || 'данные требуют проверки'}` : '—',
      },
    ],
    [canEdit, handleStatusChange]
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Многоэтажки"
        subtitle="Реестр многоквартирных домов, нарушений и сроков контроля"
        icon={Landmark}
        tone="from-sky-500 to-cyan-500"
      >
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        <div className="flex items-center gap-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
          <input
            value={addressFilter}
            onChange={(e) => setAddressFilter(e.target.value)}
            placeholder="Поиск по адресу…"
            className="input-field !py-2 pl-9 pr-8 text-[13px] w-64"
          />
        </div>
        <select
          value={monthYearFilter}
          onChange={(e) => setMonthYearFilter(e.target.value)}
          className="input-field select-field w-48"
          title="Фильтр по месяцу/году ВМК"
        >
          <option value="">Все месяцы</option>
          <option value="05.2023">05.2023</option>
          <option value="06.2023">06.2023</option>
          <option value="07.2023">07.2023</option>
          <option value="08.2023">08.2023</option>
          <option value="09.2023">09.2023</option>
          <option value="10.2023">10.2023</option>
          <option value="11.2023">11.2023</option>
          <option value="12.2023">12.2023</option>
          <option value="01.2024">01.2024</option>
          <option value="02.2024">02.2024</option>
          <option value="03.2024">03.2024</option>
          <option value="04.2024">04.2024</option>
          <option value="05.2024">05.2024</option>
          <option value="06.2024">06.2024</option>
          <option value="07.2024">07.2024</option>
          <option value="08.2024">08.2024</option>
          <option value="09.2024">09.2024</option>
          <option value="10.2024">10.2024</option>
          <option value="11.2024">11.2024</option>
          <option value="12.2024">12.2024</option>
          <option value="01.2025">01.2025</option>
          <option value="02.2025">02.2025</option>
          <option value="03.2025">03.2025</option>
          <option value="04.2025">04.2025</option>
          <option value="05.2025">05.2025</option>
          <option value="06.2025">06.2025</option>
          <option value="07.2025">07.2025</option>
          <option value="08.2025">08.2025</option>
          <option value="09.2025">09.2025</option>
          <option value="10.2025">10.2025</option>
          <option value="11.2025">11.2025</option>
          <option value="12.2025">12.2025</option>
        </select>
        <Button
          variant={onlyAnomalies ? 'default' : 'secondary'}
          onClick={() => setOnlyAnomalies((v) => !v)}
          title="Показать только записи с аномалиями данных (статус «устранено» при выявлено > устранено, структурные несостыковки и превышение 3-месячных сроков усиленного режима, нераспознанные даты)"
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
          title="Активный усиленный режим"
          value={onEnhancedControl}
          icon={ShieldCheck}
          color="yellow"
        />
        <StatCard title="Устранено не полностью" value={partialCount} icon={AlertCircle} color="yellow" />
      </div>

      {!loading && (
        <StatusFilterChips value={statusFilter} onChange={setStatusFilter} counts={statusCounts} />
      )}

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
          columns={columns as any}
          data={visibleRows}
          exportFilename="multistory_buildings"
          showExport
          titleKey="building_address"
          rowLink={(row) => `/apartment-buildings/${row.id}`}
          rowClassName={getRowStatusClass}
          groupBy={getRecordStatusCode}
          groups={STATUS_GROUPS as any}
          defaultView="groups"
          tableMinWidth={1720}
          syncUrlSearch
          detailFields={(row) => [
            { label: 'Внеплановая проверка исполнения предписания', value: textOrNull(row.unscheduled_prescription_check) },
            { label: 'Усиленный режим: I-перевод до', value: textOrNull(row.enhanced_regime_1_until) },
            { label: 'Усиленный режим: II-перевод до', value: textOrNull(row.enhanced_regime_2_until) },
            { label: 'Проверка в усиленном режиме: I-дата', value: textOrNull(row.enhanced_inspection_1_date) },
            { label: 'Проверка в усиленном режиме: II-дата', value: textOrNull(row.enhanced_inspection_2_date) },
            { label: 'Статус (полная формулировка)', value: textOrNull(row.status_raw ?? row.status) },
            { label: 'Выявленные нарушения (полный текст)', value: textOrNull(row.violations_found), full: true, tone: 'danger' },
            { label: 'Устранённые нарушения (полный текст)', value: textOrNull(row.violations_resolved), full: true, tone: 'success' },
            { label: 'Примечание (инспектор, пометки)', value: textOrNull(row.notes), full: true },
          ]}
          emptyMessage={onlyAnomalies ? 'Записей, требующих проверки данных, не найдено' : 'Записей не найдено'}
        />
      )}
    </div>
  );
}
