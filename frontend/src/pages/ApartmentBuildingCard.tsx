import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { DepartmentField } from '@/components/DepartmentField';
import { useAuth } from '@/hooks/useAuth';
import { insertWithRowIndex } from '@/lib/rowIndex';
import { addWorkingDays, formatDate } from '@/types';
import { Save, Edit, ArrowLeft, Building2, Landmark, Clock, AlertTriangle } from 'lucide-react';

export default function ApartmentBuildingCard() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { profile } = useAuth();
  const [record, setRecord] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isNew = id === 'new' || !id;
  const readOnly = profile?.role === 'viewer';

  useEffect(() => {
    if (isNew) {
      setRecord({} as any);
      setLoading(false);
      return;
    }
    loadRecord();
  }, [id, isNew]);

  async function loadRecord() {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('apartment_buildings')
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
      const updates: Record<string, any> = {
        updated_at: new Date().toISOString(),
      };

      // Собираем данные из формы по id полей
      const form = document.getElementById('apartment-building-form') as HTMLFormElement | null;
      let department = '';
      if (form) {
        const formData = new FormData(form);
        department = String(formData.get('department') || '');
        updates.name = formData.get('name') || null;
        updates.building_address = formData.get('building_address') || null;
        updates.floors = formData.get('floors') ? parseInt(String(formData.get('floors')), 10) : null;
        updates.vmk_date = formData.get('vmk_date') || null;
        updates.violations_found = formData.get('violations_found') || null;
        updates.violations_fixed = formData.get('violations_fixed') || null;
        updates.prescription_deadline = formData.get('prescription_deadline') || null;
        updates.intensified_control_until = formData.get('intensified_control_until') || null;
        updates.intensified_control_check = formData.get('intensified_control_check') || null;
        updates.status = formData.get('status') || null;
        updates.notes = formData.get('notes') || null;
      }

      if (isNew) {
        const dept = department || profile?.department || '';
        if (!dept) throw new Error('Укажите подразделение');
        await insertWithRowIndex('apartment_buildings', updates, dept);
      } else {
        const { error } = await supabase
          .from('apartment_buildings')
          .update(updates)
          .eq('id', id);
        if (error) throw error;
      }

      setSaving(false);
      navigate('/apartment-buildings');
    } catch (err: any) {
      setSaving(false);
      setError(err.message || 'Ошибка сохранения');
    }
  };

  const prescriptionDeadline = record.prescription_deadline
    ? new Date(record.prescription_deadline)
    : null;
  const actDeadline = prescriptionDeadline
    ? addWorkingDays(prescriptionDeadline, 10)
    : null;
  const isOverdueAct = actDeadline && new Date(actDeadline) < new Date();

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
          subtitle={isNew ? 'Заполните данные многоквартирного дома' : record.building_address || 'Данные многоквартирного дома'}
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
          <StatCard title="Этажность" value={record.floors ?? '—'} icon={Building2} />
          <StatCard title="ВМК (дата)" value={formatDate(record.vmk_date)} icon={Clock} />
          <StatCard
            title="Статус акта"
            value={record.prescription_deadline ? (isOverdueAct ? 'Просрочено' : 'В срок') : '—'}
            icon={AlertTriangle}
            color={isOverdueAct ? 'red' : 'green'}
          />
        </div>
      )}

      <div className="card">
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">
            <Edit className="h-4 w-4" /> Данные многоквартирного дома
          </h2>
        </div>

        <form id="apartment-building-form" className="p-6 space-y-6" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <DepartmentField isNew={isNew} />
            <div className="space-y-2">
              <label className="label !mb-0">
                Наименование, юр. адрес
              </label>
              <input
                name="name"
                defaultValue={record.name}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Адрес жилого дома
              </label>
              <input
                name="building_address"
                defaultValue={record.building_address}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Этажность
              </label>
              <input
                type="number"
                name="floors"
                defaultValue={record.floors}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                ВМК (дата проведения)
              </label>
              <input
                type="date"
                name="vmk_date"
                defaultValue={record.vmk_date}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Выявленные нарушения
              </label>
              <input
                name="violations_found"
                defaultValue={record.violations_found}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Устранённые нарушения
              </label>
              <input
                name="violations_fixed"
                defaultValue={record.violations_fixed}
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
              <label className="label !mb-0">
                Статус
              </label>
              <input
                name="status"
                defaultValue={record.status}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Примечание
              </label>
              <textarea
                name="notes"
                rows={3}
                defaultValue={record.notes}
                className="input-field"
              />
            </div>
          </div>

          <div className="sticky bottom-[78px] lg:bottom-4 z-20 mt-2 flex flex-col-reverse gap-2 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white/95 dark:bg-ink-900/95 p-3 shadow-lift backdrop-blur-xl sm:flex-row">
            {!readOnly && (
              <Button onClick={handleSave} loading={saving}>
                <Save className="h-4 w-4 mr-2" /> Сохранить
              </Button>
            )}
            <Button
              onClick={() => navigate('/apartment-buildings')}
              variant="secondary"
            >
              Отмена
            </Button>
          </div>
        </form>
      </div>

      <div className="rounded-2xl border border-amber-200/70 dark:border-amber-500/20 bg-amber-50/70 dark:bg-amber-500/10 p-4">
        <h3 className="text-xs font-semibold text-amber-800 uppercase mb-2">
          Нормы Закона ПМР (ред. от 11.07.2026)
        </h3>
        <ul className="text-sm text-amber-700 space-y-1 list-disc list-inside">
          <li>ст. 7: плановая проверка — до 1 месяца; внеплановая — до 15 рабочих дней.</li>
          <li>ст. 10: акт плановой проверки — 10 раб. дней; акт внеплановой — 3 раб. дня.</li>
          <li>ст. 8: усиленный режим контроля — до 3 мес. при неисполнении предписания; до 6 мес. при повторных нарушениях.</li>
        </ul>
      </div>
    </div>
  );
}

