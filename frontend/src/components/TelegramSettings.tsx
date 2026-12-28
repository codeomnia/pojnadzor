import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { Button } from '@/components/ui/button';
import { Mail, Save, Phone, AlertCircle } from 'lucide-react';

interface TelegramSettingsProps {
  department: string;
}

export default function TelegramSettings({
  department,
}: TelegramSettingsProps) {
  const [setting, setSetting] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    loadSetting();
  }, [department]);

  async function loadSetting() {
    const { data } = await supabase
      .from('notification_settings')
      .select('*')
      .eq('department', department)
      .single();
    setSetting(data ?? null);
    setLoading(false);
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      const upsertData = {
        department,
        telegram_bot_token: (document.getElementById('bot_token') as HTMLInputElement)?.value || null,
        notify_before_days: parseInt((document.getElementById('notify_days') as HTMLInputElement)?.value || '2', 10),
        enabled: true,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('notification_settings')
        .upsert(upsertData, { onConflict: 'department' });

      if (error) throw error;

      const { data: updated } = await supabase
        .from('notification_settings')
        .select('*')
        .eq('department', department)
        .single();
      setSetting(updated);
    } catch (err: any) {
      setError(err.message || 'Ошибка сохранения');
    } finally {
      setSaving(false);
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

  return (
    <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
        <h2 className="text-sm font-semibold text-gray-900 flex items-center gap-2">
          <Mail className="h-4 w-4" /> Настройки Telegram-уведомлений
        </h2>
      </div>

      <div className="p-6 space-y-6">
        <div className="space-y-2">
          <label className="text-xs font-medium text-gray-500 uppercase">
            Токен бота Telegram
          </label>
          <input
            id="bot_token"
            type="text"
            defaultValue={setting?.telegram_bot_token || ''}
            placeholder="123456789:ABCdefGHIjklMNOpqrsTUVwxyz"
            className="input-field"
          />
          <p className="text-xs text-gray-400">
            Получите токен у @BotFather. Оставьте пустым для использования общего токена.
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-gray-500 uppercase">
            Напоминать за N дней до срока акта
          </label>
          <input
            id="notify_days"
            type="number"
            min="0"
            max="30"
            defaultValue={setting?.notify_before_days ?? 2}
            className="input-field w-20"
          />
          <p className="text-xs text-gray-400">
            Например, 2 — присылать предупреждение за 2 рабочих дня до истечения срока.
          </p>
        </div>

        <div className="space-y-2">
          <label className="text-xs font-medium text-gray-500 uppercase">
            ID чата для уведомлений (профили)
          </label>
          <p className="text-xs text-gray-400">
            Каждый сотрудник может указать свой Telegram chat ID в профиле.
            Уведомления будут отправляться всем сотрудникам подразделения, у которых указан chat ID.
          </p>
        </div>

        {setting && (
          <div className="p-3 rounded bg-blue-50 border border-blue-100">
            <p className="text-xs text-blue-700 font-medium">Текущие настройки:</p>
            <ul className="text-xs text-blue-600 list-disc list-inside mt-1 space-y-1">
              <li>Подразделение: <span className="font-medium">{department}</span></li>
              <li>
                Бот: {setting.telegram_bot_token ? 'Настроен' : 'Не настроен (используется общий)'}
              </li>
              <li>Напоминать за: {setting.notify_before_days} раб. дней</li>
              <li>Уведомления: {setting.enabled ? 'Включены' : 'Выключены'}</li>
            </ul>
          </div>
        )}

        {error && (
          <div className="p-3 rounded bg-red-50 text-red-700 text-sm border border-red-100">
            <AlertCircle className="w-4 h-4 mr-2 inline" />
            {error}
          </div>
        )}

        <div className="flex gap-3">
          <Button onClick={handleSave} loading={saving}>
            <Save className="h-4 w-4 mr-2" /> Сохранить настройки
          </Button>
        </div>
      </div>

      <div className="border-t border-gray-200 bg-gray-50 p-4">
        <h3 className="text-xs font-semibold text-gray-500 uppercase mb-2">
          Как получить chat ID
        </h3>
        <ol className="text-sm text-gray-600 list-decimal list-inside space-y-1">
          <li>Напишите боту <span className="font-mono text-gray-800">@userinfobot</span> в Telegram.</li>
          <li>Скопируйте свой ID (цифры).</li>
          <li>В профиле приложения укажите этот ID в поле "Telegram chat ID".</li>
        </ol>
      </div>
    </div>
  );
}

