import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { StatCard, ActDeadlineBadge } from '@/components/layout';
import { formatDate } from '@/types';
import { addWorkingDays } from '@/types';
import { Save, Edit, ArrowLeft, Building2, ShieldAlert, Clock, CheckCircle2 } from 'lucide-react';

export default function InspectionCard() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [record, setRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [inspectionType, setInspectionType] = useState<'plan' | 'unscheduled'>('plan');
  const isNew = id === 'new' || !id;

  useEffect(() => {
    if (isNew) {
      setRecord(null);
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

      const form = document.getElementById('juridical-person-form');
      if (form) {
        const formData = new FormData(form);
        updates.name = formData.get('name') || null;
        updates.object_name = formData.get('object_name') || null;
        updates.factual_address = formData.get('factual_address') || null;
        updates.planned_month_year = formData.get('planned_month_year') || null;
        updates.control_case_raw = formData.get('control_case_raw') || null;
        updates.control_case_zone = formData.get('control_case_zone') ? parseInt(String(formData.get('control_case_zone')), 10) : null;
        updates.control_case_number = formData.get('control_case_number') || null;
        updates.plan_event_date = formData.get('plan_event_date') || null;
        updates.prescription_deadline = formData.get('prescription_deadline') || null;
        updates.unscheduled_prescription_check = formData.get('unscheduled_prescription_check') || null;
        updates.work_suspension_date = formData.get('work_suspension_date') || null;
        updates.intensified_control_until = formData.get('intensified_control_until') || null;
        updates.intensified_control_check = formData.get('intensified_control_check') || null;
        updates.violations_found = formData.get('violations_found') ? parseInt(String(formData.get('violations_found')), 10) : null;
        updates.violations_fixed = formData.get('violations_fixed') ? parseInt(String(formData.get('violations_fixed')), 10) : null;
        updates.admin_measures = formData.get('admin_measures') || null;
        updates.notes = formData.get('notes') || null;
        updates.status = formData.get('status') || null;
      }

      const { error } = isNew
        ? await supabase.from('juridical_persons').insert(updates)
        : await supabase.from('juridical_persons').update(updates).eq('id', id);
      if (error) throw error;

      setSaving(false);
      navigate('/juridical-persons');
    } catch (err: any) {
      setSaving(false);
      setError(err.message || 'Ошибка сохранения');
    }
  };

  const prescriptionDeadline = record.prescription_deadline
    ? new Date(record.prescription_deadline)
    : null;
  const planActDeadline = prescriptionDeadline
    ? addWorkingDays(prescriptionDeadline, 10)
    : null;
  const unscheduledActDeadline = prescriptionDeadline
    ? addWorkingDays(prescriptionDeadline, 3)
    : null;
  const activeActDeadline =
    inspectionType === 'plan' ? planActDeadline : unscheduledActDeadline;
  const isOverdue =
    activeActDeadline && new Date(activeActDeadline) < new Date();

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <Link to="/juridical-persons" className="flex items-center gap-2 text-sm text-red-600 hover:underline">
          <ArrowLeft className="h-4 w-4" /> Назад к реестру
        </Link>
        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-gray-500">Тип проверки:</span>
          <select
            value={inspectionType}
            onChange={(e) => setInspectionType(e.target.value as 'plan' | 'unscheduled')}
            className="text-xs font-medium rounded-md border px-2 py-1"
          >
            <option value="plan">Плановая</option>
            <option value="unscheduled">Внеплановая</option>
          </select>
          {inspectionType === 'unscheduled' && (
            <span className="text-xs bg-blue-50 text-blue-700 px-2 py-1 rounded border border-blue-100">
              Прокуратура уведомлена (ст. 7-1)
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 text-red-700 text-sm border border-red-100">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard title="Юр. лицо / ИП" value={record.name || '—'} icon={Building2} />
        <StatCard title="Зона" value={record.control_case_zone ?? '—'} icon={ShieldAlert} />
        <StatCard
          title="№ контрольно-надз. дела"
          value={record.control_case_number ?? record.control_case_raw ?? '—'}
          icon={CheckCircle2}
        />
        <StatCard
          title="Статус акта"
          value={record.prescription_deadline ? (isOverdue ? 'Просрочено' : 'В срок') : '—'}
          icon={Clock}
          color={isOverdue ? 'red' : 'green'}
        />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
            <Edit className="h-4 w-4" /> Данные проверки
          </h2>
        </div>

        <form id="juridical-person-form" className="p-6 space-y-6" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
                Наименование, юр. адрес / ФИО ИП
              </label>
              <input
                name="name"
                defaultValue={record.name}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
                Объект, фактический адрес деятельности
              </label>
              <input
                name="object_name"
                defaultValue={record.object_name}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
                Дата планируемого мероприятия (месяц, год)
              </label>
              <input
                name="planned_month_year"
                defaultValue={record.planned_month_year}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
                № контрольно-наблюд. дела (как в файле)
              </label>
              <input
                name="control_case_raw"
                defaultValue={record.control_case_raw}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
                Зона инспектора (первая цифра дела)
              </label>
              <input
                type="number"
                name="control_case_zone"
                defaultValue={record.control_case_zone}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
                Номер дела без зоны
              </label>
              <input
                name="control_case_number"
                defaultValue={record.control_case_number}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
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
              <label className="text-xs font-medium text-gray-500 uppercase">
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
              <label className="text-xs font-medium text-gray-500 uppercase">
                Внеплановое мероприятие (исполнение предписания)
              </label>
              <input
                type="date"
                name="unscheduled_prescription_check"
                defaultValue={record.unscheduled_prescription_check}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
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
              <label className="text-xs font-medium text-gray-500 uppercase">
                Усиленный контроль до
              </label>
              <input
                type="date"
                name="intensified_control_until"
                defaultValue={record.intensified_control_until}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
                Внеплановое мероприятие (усиленный режим)
              </label>
              <input
                type="date"
                name="intensified_control_check"
                defaultValue={record.intensified_control_check}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium text-gray-500 uppercase">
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
              <label className="text-xs font-medium text-gray-500 uppercase">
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
              <label className="text-xs font-medium text-gray-500 uppercase">
                Статус
              </label>
              <input
                name="status"
                defaultValue={record.status}
                className="input-field"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-medium text-gray-500 uppercase">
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
            <label className="text-xs font-medium text-gray-500 uppercase">
              Примечания
            </label>
            <textarea
              name="notes"
              rows={3}
              defaultValue={record.notes}
              className="input-field"
            />
          </div>

          <div className="pt-4 border-t border-gray-200 flex gap-3">
            <Button onClick={handleSave} loading={saving}>
              <Save className="h-4 w-4 mr-2" /> Сохранить
            </Button>
            <Button
              onClick={() => navigate('/juridical-persons')}
              variant="secondary"
            >
              Отмена
            </Button>
          </div>
        </form>
      </div>

      <div className="rounded-lg border border-gray-200 bg-amber-50 p-4">
        <h3 className="text-xs font-semibold text-amber-800 uppercase mb-2">
          Нормы Закона ПМР (ред. от 11.07.2026)
        </h3>
        <ul className="text-sm text-amber-700 space-y-1 list-disc list-inside">
          <li>ст. 7: плановая проверка — до 1 месяца; внеплановая — до 15 рабочих дней.</li>
          <li>ст. 7-1: о внеплановой проверке Прокуратура уведомляется в день подписания приказа.</li>
          <li>ст. 10: акт плановой проверки — 10 раб. дней; акт внеплановой — 3 раб. дня.</li>
          <li>ст. 10: вручение под расписку — 3 раб. дня; по почте — 5 раб. дней.</li>
          <li>ст. 8: усиленный режим контроля — до 3 мес. при неисполнении предписания; до 6 мес. при повторных нарушениях.</li>
        </ul>
      </div>
    </div>
  );
}

