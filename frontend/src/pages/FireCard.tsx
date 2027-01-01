import { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { StatCard } from '@/components/layout';
import { PageHeader } from '@/components/PageHeader';
import { DepartmentField } from '@/components/DepartmentField';
import { useAuth } from '@/hooks/useAuth';
import { insertWithRowIndex } from '@/lib/rowIndex';
import { formatDate } from '@/types';
import { Save, Edit, ArrowLeft, ShieldAlert, Clock, AlertTriangle } from 'lucide-react';

export default function FireCard() {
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
        .from('fires')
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

      const form = document.getElementById('fire-form') as HTMLFormElement | null;
      let department = '';
      if (form) {
        const formData = new FormData(form);
        department = String(formData.get('department') || '');
        updates.fire_card_number = formData.get('fire_card_number') || null;
        updates.fire_date = formData.get('fire_date') || null;
        updates.fire_time = formData.get('fire_time') || null;
        updates.settlement = formData.get('settlement') || null;
        updates.address = formData.get('address') || null;
        updates.owner = formData.get('owner') || null;
        updates.object = formData.get('object') || null;
        updates.cause = formData.get('cause') || null;
        updates.guilty_person = formData.get('guilty_person') || null;
        updates.damage_amount = formData.get('damage_amount') ? parseFloat(String(formData.get('damage_amount')).replace(/,/g, '.')) : null;
        updates.injured = formData.get('injured') || null;
        updates.deceased = formData.get('deceased') || null;
        updates.decision = formData.get('decision') || null;
        updates.measures = formData.get('measures') || null;
        updates.notes = formData.get('notes') || null;
      }

      if (isNew) {
        const dept = department || profile?.department || '';
        if (!dept) throw new Error('Укажите подразделение');
        await insertWithRowIndex('fires', updates, dept);
      } else {
        const { error } = await supabase.from('fires').update(updates).eq('id', id);
        if (error) throw error;
      }

      setSaving(false);
      navigate('/fires');
    } catch (err: any) {
      setSaving(false);
      setError(err.message || 'Ошибка сохранения');
    }
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3">
        <Link
          to="/fires"
          className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-brand-600 hover:underline dark:text-rose-300"
        >
          <ArrowLeft className="h-4 w-4" /> Назад к реестру
        </Link>
        <PageHeader
          title={isNew ? 'Новый пожар' : 'Карточка пожара'}
          subtitle={isNew ? 'Заполните сведения о пожаре' : record.address || 'Данные пожара'}
          icon={ShieldAlert}
          tone="from-rose-500 to-red-600"
        />
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 text-red-700 text-sm border border-red-100">
          {error}
        </div>
      )}

      {!isNew && (
        <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          <StatCard title="Дата пожара" value={formatDate(record.fire_date)} icon={Clock} />
          <StatCard title="Ущерб (руб.)" value={record.damage_amount ? record.damage_amount.toLocaleString('ru-RU') : '—'} icon={AlertTriangle} color="red" />
          <StatCard title="Насел. пункт" value={record.settlement || '—'} icon={ShieldAlert} />
          <StatCard title="Виновное лицо" value={record.guilty_person ? 'Есть' : '—'} icon={AlertTriangle} />
        </div>
      )}

      <div className="card">
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">
            <Edit className="h-4 w-4" /> Данные пожара
          </h2>
        </div>

        <form id="fire-form" className="p-6 space-y-6" onSubmit={(e) => e.preventDefault()}>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <DepartmentField isNew={isNew} />
            <div className="space-y-2">
              <label className="label !mb-0">
                № карточки (госстат. отчётность)
              </label>
              <input
                name="fire_card_number"
                defaultValue={record.fire_card_number}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Дата возникновения пожара
              </label>
              <input
                type="date"
                name="fire_date"
                defaultValue={record.fire_date}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Время обнаружения
              </label>
              <input
                type="time"
                name="fire_time"
                defaultValue={record.fire_time}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Населённый пункт
              </label>
              <input
                name="settlement"
                defaultValue={record.settlement}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Адрес
              </label>
              <input
                name="address"
                defaultValue={record.address}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Собственник
              </label>
              <input
                name="owner"
                defaultValue={record.owner}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Объект пожара
              </label>
              <input
                name="object"
                defaultValue={record.object}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Причина пожара
              </label>
              <input
                name="cause"
                defaultValue={record.cause}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Виновное лицо
              </label>
              <input
                name="guilty_person"
                defaultValue={record.guilty_person}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Материальный ущерб (руб.)
              </label>
              <input
                type="number"
                name="damage_amount"
                defaultValue={record.damage_amount}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Получили травмы
              </label>
              <input
                name="injured"
                defaultValue={record.injured}
                className="input-field"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Погибшие
              </label>
              <input
                name="deceased"
                defaultValue={record.deceased}
                className="input-field"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="label !mb-0">
              Принятое решение по пожару
            </label>
            <textarea
              name="decision"
              rows={3}
              defaultValue={record.decision}
              className="input-field"
            />
          </div>
          <div className="space-y-2">
            <label className="label !mb-0">
              Принятые меры и возмещение ущерба
            </label>
            <textarea
              name="measures"
              rows={3}
              defaultValue={record.measures}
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

          <div className="sticky bottom-[78px] lg:bottom-4 z-20 mt-2 flex flex-col-reverse gap-2 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white/95 dark:bg-ink-900/95 p-3 shadow-lift backdrop-blur-xl sm:flex-row">
            {!readOnly && (
              <Button onClick={handleSave} loading={saving}>
                <Save className="h-4 w-4 mr-2" /> Сохранить
              </Button>
            )}
            <Button
              onClick={() => navigate('/fires')}
              variant="secondary"
            >
              Отмена
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

