import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { DepartmentField } from '@/components/DepartmentField';
import { StatusSelect } from '@/components/StatusSelect';
import { useAuth } from '@/hooks/useAuth';
import { insertWithRowIndex } from '@/lib/rowIndex';
import { addWorkingDays, formatDate } from '@/types';
import {
  getTrafficLight,
  getArticleHints,
  TRAFFIC_LIGHT_META,
  normalizeStatusCode,
  type DeadlineRecord,
} from '@/lib/deadlines';
import {
  isMissingSchemaError,
  normalizeLegacyMultistory,
  MULTISTORY_TABLE,
} from '@/lib/multistory';
import { STATUS_ACCENT_CLASS } from '@/lib/statuses';
import { Save, Edit, ArrowLeft, Building2, Landmark, Clock, AlertTriangle, Info } from 'lucide-react';

function intOrNull(value: FormDataEntryValue | null): number | null {
  const s = String(value ?? '').trim();
  if (!s) return null;
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? null : Math.max(0, n);
}

export default function ApartmentBuildingCard() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [record, setRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusValue, setStatusValue] = useState('');
  const isNew = id === 'new' || !id;
  const readOnly = profile?.role === 'viewer';

  useEffect(() => {
    if (isNew) {
      setRecord({} as any);
      setStatusValue('');
      setLoading(false);
      return;
    }
    loadRecord();
  }, [id, isNew]);

  async function loadRecord() {
    setLoading(true);
    try {
      let data: any;
      let loadError: any = null;
      const primary = await supabase
        .from(MULTISTORY_TABLE)
        .select('*')
        .eq('id', id)
        .single();
      if (primary.error) {
        loadError = primary.error;
        if (isMissingSchemaError(primary.error)) {
          const legacy = await supabase
            .from('apartment_buildings')
            .select('*')
            .eq('id', id)
            .single();
          if (legacy.error) throw legacy.error;
          data = normalizeLegacyMultistory(legacy.data);
          loadError = null;
        }
      } else {
        data = primary.data;
      }
      if (loadError) throw loadError;
      setRecord(data);
      setStatusValue(data.status_raw ?? data.status ?? '');
    } catch (err: any) {
      setError(err.message || 'Карточка не найдена');
    } finally {
      setLoading(false);
    }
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

  if (!isNew && (error || !record)) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <AlertTriangle className="h-8 w-8 text-red-500 mb-2" />
        <h2 className="text-sm font-medium text-gray-900">{error || 'Карточка не найдена'}</h2>
        <Button onClick={() => navigate(-1)} variant="secondary">
          Назад
        </Button>
      </div>
    );
  }

  const handleSave = async () => {
    setSaving(true);
    setError('');
    try {
      const form = document.getElementById('apartment-building-form') as HTMLFormElement | null;
      const formData = new FormData(form ?? undefined);
      const department = String(formData.get('department') || '');
      const dept = department || profile?.department || '';
      const updatedAt = new Date().toISOString();

      /* ---------- Канонические поля multistory_buildings ---------- */
      const updates: Record<string, any> = {
        management_org_info: (formData.get('management_org_info') as string) || null,
        building_address: (formData.get('building_address') as string) || null,
        floors_count: intOrNull(formData.get('floors_count')),
        vmk_date: (formData.get('vmk_date') as string) || null,
        violations_found: intOrNull(formData.get('violations_found')),
        violations_resolved: intOrNull(formData.get('violations_resolved')),
        prescription_due_date: (formData.get('prescription_due_date') as string) || null,
        enhanced_regime_1_until: (formData.get('enhanced_regime_1_until') as string) || null,
        enhanced_inspection_1_date: (formData.get('enhanced_inspection_1_date') as string) || null,
        enhanced_regime_2_until: (formData.get('enhanced_regime_2_until') as string) || null,
        enhanced_inspection_2_date: (formData.get('enhanced_inspection_2_date') as string) || null,
        status_raw: (formData.get('status_raw') as string) || null,
        notes: (formData.get('notes') as string) || null,
        // Код статуса пересчитает триггер БД из status_raw
        status_code: null,
        updated_at: updatedAt,
      };

      /* ---------- Старые имена полей (до применения schema.sql) ---------- */
      const foundNum = intOrNull(formData.get('violations_found'));
      const resolvedNum = intOrNull(formData.get('violations_resolved'));
      const legacy: Record<string, any> = {
        name: updates.management_org_info,
        building_address: updates.building_address,
        floors: updates.floors_count,
        vmk_date: updates.vmk_date,
        violations_found:
          updates.violations_found == null
            ? record?.violations_found_raw ?? null
            : String(foundNum),
        violations_fixed:
          updates.violations_resolved == null
            ? record?.violations_resolved_raw ?? null
            : String(resolvedNum),
        prescription_deadline: updates.prescription_due_date,
        intensified_control_until: updates.enhanced_regime_1_until,
        intensified_control_check: updates.enhanced_inspection_1_date,
        status: updates.status_raw,
        notes: updates.notes,
        updated_at: updatedAt,
      };

      const saveCanonical = async (payload: Record<string, any>) => {
        if (isNew) {
          if (!dept) throw new Error('Укажите подразделение');
          await insertWithRowIndex(MULTISTORY_TABLE, payload, dept);
        } else {
          const { error } = await supabase
            .from(MULTISTORY_TABLE)
            .update(payload)
            .eq('id', id);
          if (error) throw error;
        }
      };

      const saveLegacy = async (payload: Record<string, any>) => {
        if (isNew) {
          if (!dept) throw new Error('Укажите подразделение');
          await insertWithRowIndex('apartment_buildings', payload, dept);
        } else {
          const { error } = await supabase
            .from('apartment_buildings')
            .update(payload)
            .eq('id', id);
          if (error) throw error;
        }
      };

      try {
        await saveCanonical(updates);
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        await saveLegacy(legacy);
        if (updates.enhanced_regime_2_until || updates.enhanced_inspection_2_date) {
          setError(
            'Сохранено в старую схему: поля II-перевода/II-даты станут доступны после применения supabase/schema.sql.'
          );
        }
      }

      setSaving(false);
      navigate('/apartment-buildings');
    } catch (err: any) {
      setSaving(false);
      setError(err.message || 'Ошибка сохранения');
    }
  };

  const prescriptionDeadline = record.prescription_due_date
    ? new Date(record.prescription_due_date)
    : null;
  const actDeadline = prescriptionDeadline
    ? addWorkingDays(prescriptionDeadline, 10)
    : null;
  const isOverdueAct = actDeadline && new Date(actDeadline) < new Date();

  const trafficLight = getTrafficLight((record || {}) as DeadlineRecord);
  const trafficMeta = TRAFFIC_LIGHT_META[trafficLight.status];
  const articleHints = getArticleHints(record || {});
  const warningHints = articleHints.filter((h) => h.level === 'warning');
  const statusAccent = STATUS_ACCENT_CLASS[normalizeStatusCode(null, statusValue || null)] ?? '';

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3">
        <Link
          to="/apartment-buildings"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline dark:text-rose-300"
        >
          <ArrowLeft className="h-4 w-4" /> Назад к реестру
        </Link>
        <PageHeader
          title={isNew ? 'Новая многоэтажка' : 'Карточка многоэтажки'}
          subtitle={
            isNew
              ? 'Заполните данные многоквартирного дома'
              : record.building_address || record.management_org_info || 'Данные многоквартирного дома'
          }
          icon={Landmark}
          tone="from-sky-500 to-cyan-500"
        />
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 text-red-700 text-sm border border-red-100">
          {error}
        </div>
      )}

      {!isNew && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard title="Адрес дома" value={record.building_address || '—'} icon={Landmark} />
          <StatCard title="Этажность" value={record.floors_count ?? '—'} icon={Building2} />
          <StatCard title="ВМК (дата)" value={formatDate(record.vmk_date)} icon={Clock} />
          <StatCard
            title="Статус акта"
            value={record.prescription_due_date ? (isOverdueAct ? 'Просрочено' : 'В срок') : '—'}
            icon={AlertTriangle}
            color={isOverdueAct ? 'red' : 'green'}
          />
        </div>
      )}

      {!isNew && (
        <div className={`flex flex-col gap-2 rounded-2xl border p-4 ${trafficMeta.badgeClass}`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${trafficMeta.dotClass}`} />
            <span className="text-sm font-bold">Светофор сроков: {trafficMeta.label}</span>
            {record.has_data_anomaly && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200">
                <AlertTriangle className="h-3 w-3" /> Данные требуют проверки
              </span>
            )}
          </div>
          {trafficLight.reasons.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-xs font-medium">
              {trafficLight.reasons.map((reason) => (
                <li key={reason.code}>{reason.message}</li>
              ))}
            </ul>
          )}
          {record.has_data_anomaly && record.anomaly_note && (
            <p className="text-xs font-semibold">Аномалия импорта: {String(record.anomaly_note)}</p>
          )}
        </div>
      )}

      <div className={`card ${statusAccent}`}>
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">
            <Edit className="h-4 w-4" /> Данные многоквартирного дома
          </h2>
        </div>

        <form id="apartment-building-form" className="p-6 space-y-6" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <DepartmentField isNew={isNew} />
            <div className="space-y-2">
              <label className="label !mb-0">Наименование, юр. адрес</label>
              <input
                name="management_org_info"
                defaultValue={record.management_org_info ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">Адрес жилого дома</label>
              <input
                name="building_address"
                defaultValue={record.building_address ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">Этажность</label>
              <input
                type="number"
                min={0}
                name="floors_count"
                defaultValue={record.floors_count ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">ВМК (дата проведения)</label>
              <input
                type="date"
                name="vmk_date"
                defaultValue={record.vmk_date ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">Срок исполнения предписания</label>
              <input
                type="date"
                name="prescription_due_date"
                defaultValue={record.prescription_due_date ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">I-перевод: усиленный режим до</label>
              <input
                type="date"
                name="enhanced_regime_1_until"
                defaultValue={record.enhanced_regime_1_until ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">I-дата: внеплановая проверка в период усиленного режима</label>
              <input
                type="date"
                name="enhanced_inspection_1_date"
                defaultValue={record.enhanced_inspection_1_date ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">II-перевод: продление усиленного режима до</label>
              <input
                type="date"
                name="enhanced_regime_2_until"
                defaultValue={record.enhanced_regime_2_until ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">II-дата: внеплановая проверка в период продления</label>
              <input
                type="date"
                name="enhanced_inspection_2_date"
                defaultValue={record.enhanced_inspection_2_date ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">Выявлено нарушений</label>
              <input
                type="number"
                min={0}
                name="violations_found"
                defaultValue={record.violations_found ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">Устранено нарушений</label>
              <input
                type="number"
                min={0}
                name="violations_resolved"
                defaultValue={record.violations_resolved ?? ''}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">Статус</label>
              <StatusSelect
                name="status_raw"
                value={statusValue}
                onValueChange={setStatusValue}
              />
            </div>
          </div>

          {(record.violations_found_raw || record.violations_resolved_raw) && (
            <div className="rounded-xl border border-ink-200/70 bg-ink-50/70 p-3 text-xs text-ink-600 dark:border-ink-800 dark:bg-ink-900/60 dark:text-ink-300">
              <div className="mb-1 font-semibold uppercase tracking-wide text-ink-500">
                Исходный текст из выгрузки (сохраняется в БД)
              </div>
              {record.violations_found_raw && (
                <div className="whitespace-pre-line">
                  <span className="font-semibold">Выявлено: </span>
                  {record.violations_found_raw}
                </div>
              )}
              {record.violations_resolved_raw && (
                <div className="mt-1 whitespace-pre-line">
                  <span className="font-semibold">Устранено: </span>
                  {record.violations_resolved_raw}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <label className="label !mb-0">Примечание</label>
            <textarea
              name="notes"
              rows={3}
              defaultValue={record.notes ?? ''}
              className="input-field"
            />
          </div>

          <div className="sticky bottom-[78px] lg:bottom-4 z-20 mt-2 flex flex-col-reverse gap-2 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white/95 dark:bg-ink-900/95 p-3 shadow-lift backdrop-blur-xl sm:flex-row">
            {readOnly ? (
              <span className="inline-flex items-center rounded-xl bg-ink-100 dark:bg-ink-800 px-3 py-2 text-xs font-semibold text-ink-600 dark:text-ink-300">
                Роль «Наблюдатель»: только чтение, сохранение недоступно
              </span>
            ) : (
              <Button onClick={handleSave} loading={saving}>
                <Save className="h-4 w-4 mr-2" /> Сохранить
              </Button>
            )}
            <Button onClick={() => navigate('/apartment-buildings')} variant="secondary">
              Отмена
            </Button>
          </div>
        </form>
      </div>

      <div className="rounded-2xl border border-amber-200/70 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/10 p-4">
        <h3 className="flex items-center gap-2 text-xs font-semibold text-amber-800 uppercase mb-2">
          <Info className="h-3.5 w-3.5" /> Нормы Закона ПМР (ред. от 11.07.2026) — подсказки
        </h3>
        <p className="mb-2 text-[11px] text-amber-700/80 dark:text-amber-300/80">
          Подсказки носят рекомендательный характер и не блокируют сохранение карточки.
        </p>
        <ul className="text-sm text-amber-700 space-y-1 list-disc list-inside">
          <li>ст. 7: плановая проверка — до 1 месяца; внеплановая — до 15 рабочих дней.</li>
          <li>ст. 7-1: о внеплановой проверке Прокуратура уведомляется в день подписания приказа.</li>
          <li>ст. 8: плановые проверки — не чаще 1 раза в 3 года.</li>
          <li>ст. 8: усиленный режим контроля — до 3 мес. (I-перевод); при повторных нарушениях продление — до 6 мес. (II-перевод).</li>
          <li>ст. 10: акт плановой проверки — 10 раб. дней; акт внеплановой — 3 раб. дня; вручение под расписку — 3 раб. дня; по почте — 5 раб. дней.</li>
        </ul>
        {warningHints.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {warningHints.map((hint, i) => (
              <div
                key={`${hint.article}-${i}`}
                className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{hint.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
