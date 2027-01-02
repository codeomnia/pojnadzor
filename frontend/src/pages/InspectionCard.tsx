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
import {
  getTrafficLight,
  getArticleHints,
  isOverdueAct,
  validateEnhancedDates,
  getEnhancedStages,
  addMonthsToIso,
  formatDateOnly,
  TRAFFIC_LIGHT_META,
  normalizeStatusCode,
  type DeadlineRecord,
} from '@/lib/deadlines';
import { STATUS_ACCENT_CLASS } from '@/lib/statuses';
import { Save, Edit, ArrowLeft, Building2, ShieldAlert, Clock, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

/** «5/123» → зона 5, номер дела 123; без разделителя — всё значение номер дела. */
function splitControlCase(value: string): { zone: string; number: string } {
  const cleaned = String(value).trim().replace(/^№\s*/, '');
  if (!cleaned) return { zone: '', number: '' };
  const m = cleaned.match(/^(\d+)\s*[\/\\]\s*(.*)$/);
  if (m) return { zone: m[1], number: m[2].trim() };
  return { zone: '', number: cleaned };
}

export default function InspectionCard() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [record, setRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [statusValue, setStatusValue] = useState('');
  const [inspectionType, setInspectionType] = useState<'plan' | 'unscheduled'>('plan');
  // Усиленный режим: контролируемые поля (база I-перевода, I/II-перевод, I/II-дата)
  const [followup, setFollowup] = useState('');
  const [r1, setR1] = useState('');
  const [i1, setI1] = useState('');
  const [r2, setR2] = useState('');
  const [i2, setI2] = useState('');
  const [r2Manual, setR2Manual] = useState(false);
  // Контрольно-наблюдательное дело: зона инспектора и номер дела (без зоны)
  const [caseZone, setCaseZone] = useState('');
  const [caseNumber, setCaseNumber] = useState('');
  const isNew = id === 'new' || !id;
  const readOnly = profile?.role === 'viewer';

  useEffect(() => {
    if (isNew) {
      setRecord({} as any);
      setStatusValue('');
      setFollowup('');
      setR1('');
      setI1('');
      setR2('');
      setI2('');
      setR2Manual(false);
      setCaseZone('');
      setCaseNumber('');
      setError('');
      setLoading(false);
      return;
    }
    loadRecord();
  }, [id, isNew]);

  async function loadRecord() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('juridical_persons')
        .select('*')
        .eq('id', id)
        .single();
      if (error) throw error;
      setRecord(data);
      setStatusValue(data.status ?? data.status_raw ?? '');
      const nextR1 = data.enhanced_regime_1_until ?? data.intensified_control_until ?? '';
      const nextR2 = data.enhanced_regime_2_until ?? '';
      setFollowup(data.unscheduled_prescription_check ?? '');
      setR1(nextR1);
      setI1(data.enhanced_inspection_1_date ?? data.intensified_control_check ?? '');
      setR2(nextR2);
      setI2(data.enhanced_inspection_2_date ?? '');
      // Если II-перевод совпадает с I-перевод + 3 мес., считаем его автоматическим
      setR2Manual(Boolean(nextR2) && nextR2 !== addMonthsToIso(nextR1, 3));
      // КНД: «зона/номер» из файла раскладываем на два поля
      const caseFallback = splitControlCase(data.control_case_raw ?? '');
      setCaseZone(
        data.control_case_zone != null ? String(data.control_case_zone) : caseFallback.zone
      );
      setCaseNumber(
        data.control_case_number ?? (data.control_case_raw ? caseFallback.number : '')
      );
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
        <Clock className="h-8 w-8 text-red-500 mb-2" />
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
      const updates: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      const form = document.getElementById('juridical-person-form') as HTMLFormElement | null;
      let department = '';
      if (form) {
        const formData = new FormData(form);
        department = String(formData.get('department') || '');
        updates.name = formData.get('name') || null;
        updates.object_name = formData.get('object_name') || null;
        updates.factual_address = formData.get('factual_address') || null;
        updates.planned_month_year = formData.get('planned_month_year') || null;
        const zoneDigits = caseZone.replace(/\D/g, '');
        const nextZone = zoneDigits ? parseInt(zoneDigits, 10) : null;
        const nextCaseNumber = caseNumber.trim() || null;
        updates.control_case_zone = nextZone;
        updates.control_case_number = nextCaseNumber;
        updates.control_case_raw = nextCaseNumber
          ? nextZone != null
            ? `${nextZone}/${nextCaseNumber}`
            : nextCaseNumber
          : nextZone != null
          ? String(nextZone)
          : null;
        updates.plan_event_date = formData.get('plan_event_date') || null;
        updates.prescription_deadline = formData.get('prescription_deadline') || null;
        updates.unscheduled_prescription_check = followup || null;
        updates.work_suspension_date = formData.get('work_suspension_date') || null;
        updates.intensified_control_until = r1 || null;
        updates.intensified_control_check = i1 || null;
        updates.enhanced_regime_1_until = r1 || null;
        updates.enhanced_inspection_1_date = i1 || null;
        updates.enhanced_regime_2_until = r2 || null;
        updates.enhanced_inspection_2_date = i2 || null;
        updates.violations_found = formData.get('violations_found') ? parseInt(String(formData.get('violations_found')), 10) : null;
        updates.violations_fixed = formData.get('violations_fixed') ? parseInt(String(formData.get('violations_fixed')), 10) : null;
        updates.admin_measures = formData.get('admin_measures') || null;
        updates.notes = formData.get('notes') || null;
        updates.status = formData.get('status') || null;
        updates.status_raw = formData.get('status') || null;
        // Статус изменился вручную — код пересчитает триггер БД
        updates.status_code = null;
      }

      const NEW_ONLY_FIELDS = [
        'enhanced_regime_1_until',
        'enhanced_regime_2_until',
        'enhanced_inspection_1_date',
        'enhanced_inspection_2_date',
        'status_raw',
        'status_code',
      ];
      const save = async (payload: Record<string, any>) => {
        if (isNew) {
          const dept = department || profile?.department || '';
          if (!dept) throw new Error('Укажите подразделение');
          await insertWithRowIndex('juridical_persons', payload, dept);
        } else {
          const { error } = await supabase
            .from('juridical_persons')
            .update(payload)
            .eq('id', id);
          if (error) throw error;
        }
      };

      try {
        await save(updates);
      } catch (err: any) {
        // Совместимость на время до применения supabase/schema.sql:
        // если новых колонок ещё нет, сохраняем только старые поля.
        const msg = String(err?.message || err?.details || '');
        if (!/Could not find the .* column|schema cache/i.test(msg)) throw err;
        const legacy = { ...updates };
        for (const field of NEW_ONLY_FIELDS) delete legacy[field];
        await save(legacy);
      }

      setSaving(false);
      navigate('/juridical-persons');
    } catch (err: any) {
      setSaving(false);
      setError(err.message || 'Ошибка сохранения');
    }
  };

  const handleFollowupChange = (value: string) => {
    // I-перевод обновляем вместе с базой, если он не задан или был подставлен
    // автоматически (равен предыдущей базе + 3 мес.).
    const r1Auto = !r1 || r1 === addMonthsToIso(followup, 3);
    setFollowup(value);
    if (r1Auto) {
      const nextR1 = value ? addMonthsToIso(value, 3) ?? '' : '';
      setR1(nextR1);
      if (!r2Manual) setR2(nextR1 ? addMonthsToIso(nextR1, 3) ?? '' : '');
    }
  };

  const handleR1Change = (value: string) => {
    setR1(value);
    // II-перевод автоматически = I-перевод + 3 мес., пока его не изменили вручную
    if (!r2Manual) setR2(value ? addMonthsToIso(value, 3) ?? '' : '');
  };

  const handleR2Change = (value: string) => {
    setR2(value);
    setR2Manual(Boolean(value));
  };

  const handleCaseNumberChange = (value: string) => {
    // Если ввели «зона/номер» (как в файле), часть до «/» переносим в зону инспектора,
    // а часть после «/» остаётся номером контрольно-наблюдательного дела.
    const m = value.match(/^\s*№?\s*(\d+)\s*[\/\\]\s*(.*)$/);
    if (m) {
      setCaseZone(m[1]);
      setCaseNumber(m[2]);
    } else {
      setCaseNumber(value);
    }
  };

  const liveRecord: DeadlineRecord = {
    ...(record || {}),
    ...(statusValue ? { status: statusValue, status_raw: statusValue, status_code: null } : {}),
    unscheduled_prescription_check: followup || null,
    enhanced_regime_1_until: r1 || null,
    intensified_control_until: null,
    enhanced_inspection_1_date: i1 || null,
    intensified_control_check: null,
    enhanced_regime_2_until: r2 || null,
    enhanced_inspection_2_date: i2 || null,
  };
  const enhancedIssues = validateEnhancedDates(liveRecord);
  const enhancedStages = getEnhancedStages(liveRecord);
  // Статус акта — по тем же правилам, что светофор и карточка «Акты — просрочено».
  const actOverdue = isOverdueAct(liveRecord);
  const trafficLight = getTrafficLight(liveRecord);
  const trafficMeta = TRAFFIC_LIGHT_META[trafficLight.status];
  const articleHints = getArticleHints(liveRecord);
  const statusAccent = STATUS_ACCENT_CLASS[normalizeStatusCode(null, statusValue || null)] ?? '';
  const limitI = enhancedStages.stage1.limit;
  const limitII = enhancedStages.stage2.limit;

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3">
        <Link
          to="/juridical-persons"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline dark:text-rose-300"
        >
          <ArrowLeft className="h-4 w-4" /> Назад к реестру
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <PageHeader
            title={isNew ? 'Новая запись юр. лица' : 'Карточка юр. лица'}
            subtitle={isNew ? 'Заполните данные организации и проверки' : record.name || 'Данные организации и проверки'}
            icon={Building2}
            tone="from-blue-500 to-indigo-600"
          />
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white/80 dark:bg-ink-900/60 px-3 py-2">
            <span className="text-xs font-semibold text-ink-500 dark:text-ink-400">Тип проверки:</span>
            <select
              value={inspectionType}
              onChange={(e) => setInspectionType(e.target.value as 'plan' | 'unscheduled')}
              className="rounded-lg border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-900 px-2.5 py-1.5 text-xs font-semibold text-ink-800 dark:text-ink-100 focus:outline-none focus:ring-2 focus:ring-brand-400"
            >
              <option value="plan">Плановая (10 раб. дней)</option>
              <option value="unscheduled">Внеплановая (3 раб. дня)</option>
            </select>
            {inspectionType === 'unscheduled' && (
              <span className="rounded-full bg-blue-50 dark:bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                Прокуратура уведомлена (ст. 7-1)
              </span>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 text-red-700 text-sm border border-red-100">
          {error}
        </div>
      )}

      {!isNew && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard title="Юр. лицо / ИП" value={record.name || '—'} icon={Building2} />
          <StatCard
            title="Зона инспектора"
            value={record.control_case_zone ?? '—'}
            icon={ShieldAlert}
          />
          <StatCard
            title="№ контрольно-наблюд. дела"
            value={record.control_case_number ?? record.control_case_raw ?? '—'}
            icon={CheckCircle2}
          />
          <StatCard
            title="Статус акта"
            value={record.prescription_deadline ? (actOverdue ? 'Просрочено' : 'В срок') : '—'}
            icon={Clock}
            color={actOverdue ? 'red' : 'green'}
          />
        </div>
      )}

      {!isNew && (
        <div
          className={`flex flex-col gap-2 rounded-2xl border p-4 ${trafficMeta.badgeClass}`}
        >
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
            <p className="text-xs font-semibold">
              Аномалия импорта: {String(record.anomaly_note)}
            </p>
          )}
        </div>
      )}

      <div className={`card ${statusAccent}`}>
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">
            <Edit className="h-4 w-4" /> Данные проверки
          </h2>
        </div>

        <form id="juridical-person-form" className="p-6 space-y-6" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <DepartmentField isNew={isNew} />
            <div className="space-y-2">
              <label className="label !mb-0">
                Наименование, юр. адрес / ФИО ИП
              </label>
              <input
                name="name"
                defaultValue={record.name}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Объект, фактический адрес деятельности
              </label>
              <input
                name="object_name"
                defaultValue={record.object_name}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Дата планируемого мероприятия (месяц, год)
              </label>
              <input
                name="planned_month_year"
                defaultValue={record.planned_month_year}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                № контрольно-наблюд. дела
              </label>
              <input
                name="control_case_number"
                value={caseNumber}
                onChange={(e) => handleCaseNumberChange(e.target.value)}
                placeholder="например: 81 (или 6/81)"
                className="input-field"
              />
              <p className="text-[11px] text-ink-500 dark:text-ink-400">
                Если ввести формат «зона/номер» (например 6/81), зона подставится автоматически.
              </p>
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Зона инспектора
              </label>
              <input
                type="text"
                inputMode="numeric"
                name="control_case_zone"
                value={caseZone}
                onChange={(e) => setCaseZone(e.target.value.replace(/\D/g, ''))}
                placeholder="например: 6"
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Плановая проверка (дата проведения)
              </label>
              <input
                type="date"
                name="plan_event_date"
                defaultValue={record.plan_event_date}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Срок исполнения предписания
              </label>
              <input
                type="date"
                name="prescription_deadline"
                defaultValue={record.prescription_deadline}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Внеплановое мероприятие (исполнение предписания)
              </label>
              <input
                type="date"
                name="unscheduled_prescription_check"
                value={followup}
                onChange={(e) => handleFollowupChange(e.target.value)}
                className="input-field"
              />
              <p className="text-[11px] text-ink-500 dark:text-ink-400">
                База для 3-месячного срока I-перевода усиленного режима.
              </p>
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Приостановка работы (дата)
              </label>
              <input
                type="date"
                name="work_suspension_date"
                defaultValue={record.work_suspension_date}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Усиленный контроль до (I-перевод)
              </label>
              <input
                type="date"
                name="enhanced_regime_1_until"
                value={r1}
                onChange={(e) => handleR1Change(e.target.value)}
                className="input-field"
              />
              <p className="text-[11px] text-ink-500 dark:text-ink-400">
                {limitI
                  ? `3 месяца с даты внеплановой проверки — не позднее ${formatDateOnly(limitI)}.`
                  : '3 месяца с даты внеплановой проверки исполнения предписания.'}
              </p>
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Внеплановое мероприятие (усиленный режим, I-дата)
              </label>
              <input
                type="date"
                name="enhanced_inspection_1_date"
                value={i1}
                onChange={(e) => setI1(e.target.value)}
                className="input-field"
              />
              <p className="text-[11px] text-ink-500 dark:text-ink-400">
                Дата проверки в период I этапа (не позже I-перевода).
              </p>
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Усиленный контроль до (II-перевод)
              </label>
              <input
                type="date"
                name="enhanced_regime_2_until"
                value={r2}
                onChange={(e) => handleR2Change(e.target.value)}
                className="input-field"
              />
              <p className="text-[11px] text-ink-500 dark:text-ink-400">
                {limitII
                  ? `3 месяца с даты I-перевода — не позднее ${formatDateOnly(limitII)}.`
                  : 'Подставляется автоматически: I-перевод + 3 месяца.'}
              </p>
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Внеплановое мероприятие (усиленный режим, II-дата)
              </label>
              <input
                type="date"
                name="enhanced_inspection_2_date"
                value={i2}
                onChange={(e) => setI2(e.target.value)}
                className="input-field"
              />
              <p className="text-[11px] text-ink-500 dark:text-ink-400">
                Дата проверки в период II этапа (с даты I-перевода до II-перевода).
              </p>
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Выявлено нарушений
              </label>
              <input
                type="number"
                name="violations_found"
                defaultValue={record.violations_found}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Устранено нарушений
              </label>
              <input
                type="number"
                name="violations_fixed"
                defaultValue={record.violations_fixed}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Статус
              </label>
              <StatusSelect
                name="status"
                value={statusValue}
                onValueChange={setStatusValue}
              />
            </div>
          </div>

          {enhancedIssues.length > 0 && (
            <div className="space-y-1.5">
              {enhancedIssues.map((issue) => (
                <div
                  key={issue.code}
                  className={
                    issue.level === 'red'
                      ? 'flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300'
                      : issue.level === 'amber'
                      ? 'flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200'
                      : 'flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-200'
                  }
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{issue.message}</span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-2">
            <label className="label !mb-0">
              Меры административного воздействия
            </label>
            <textarea
              name="admin_measures"
              rows={3}
              defaultValue={record.admin_measures}
              className="input-field"
            />
          </div>
          <div className="space-y-2">
            <label className="label !mb-0">
              Примечания
            </label>
            <textarea
              name="notes"
              rows={3}
              defaultValue={record.notes}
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
            <Button
              onClick={() => navigate('/juridical-persons')}
              variant="secondary"
            >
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
          <li>ст. 10: акт плановой проверки — 10 раб. дней; акт внеплановой — 3 раб. дня.</li>
          <li>ст. 10: вручение под расписку — 3 раб. дня; по почте — 5 раб. дней.</li>
          <li>ст. 8: усиленный режим контроля — I-перевод на 3 мес. со дня внеплановой проверки исполнения предписания, затем II-перевод — ещё на 3 мес.; в каждом этапе проводится внеплановая проверка.</li>
        </ul>
        {articleHints.filter((h) => h.level === 'warning').length > 0 && (
          <div className="mt-3 space-y-1.5">
            {articleHints
              .filter((h) => h.level === 'warning')
              .map((hint, i) => (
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

