/**
 * notify-deadlines.mjs
 * Проверяет приближающиеся и просроченные сроки актов проверок
 * и отправляет уведомления в Telegram.
 *
 * Запуск:  node scripts/notify-deadlines.mjs
 * Переменные окружения:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   TELEGRAM_BOT_TOKEN (общий, если не указан в notification_settings)
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const FALLBACK_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error('ОШИБКА: задайте SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

/* ------------------------------------------------------------------ */
/* Вспомогательные функции                                            */
/* ------------------------------------------------------------------ */

function addWorkingDays(date: Date, days: number): Date {
  const result = new Date(date);
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) {
      added += 1;
    }
  }
  return result;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

async function sendTelegramMessage(botToken: string, chatId: string, text: string): Promise<boolean> {
  try {
    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
      }),
    });
    const json = await res.json();
    if (!json.ok) {
      console.error(`Telegram API error: ${json.description}`);
      return false;
    }
    return true;
  } catch (err: any) {
    console.error(`Telegram send error: ${err.message}`);
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Основной процесс                                                   */
/* ------------------------------------------------------------------ */

async function main() {
  console.log('[START] Проверка сроков и отправка уведомлений');

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  // Загружаем настройки уведомлений по подразделениям
  const { data: settings } = await supabase
    .from('notification_settings')
    .select('*')
    .eq('enabled', true);

  const settingsMap: Record<string, any> = {};
  (settings ?? []).forEach((s) => {
    settingsMap[s.department] = s;
  });

  // Загружаем профили с telegram_chat_id
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, department, role, telegram_chat_id');

  const profileByDept: Record<string, any[]> = {};
  (profiles ?? []).forEach((p) => {
    if (!profileByDept[p.department]) profileByDept[p.department] = [];
    profileByDept[p.department].push(p);
  });

  // Загружаем уже отправленные уведомления (чтобы не дублировать)
  const { data: log } = await supabase
    .from('notification_log')
    .select('entity_type, entity_id, notification_type');

  const logKeySet = new Set<string>();
  (log ?? []).forEach((l) => {
    logKeySet.add(`${l.entity_type}|${l.entity_id}|${l.notification_type}`);
  });

  let sentCount = 0;

  /* ---------- 1. Юр. лица: сроки актов ---------- */
  const { data: jp } = await supabase
    .from('juridical_persons')
    .select('*')
    .not('prescription_deadline', 'is', null);

  for (const row of (jp ?? [])) {
    const dept = row.department;
    const setting = settingsMap[dept];
    if (!setting) continue;

    const notifyBefore = setting.notify_before_days ?? 2;
    const deadline = row.prescription_deadline
      ? new Date(row.prescription_deadline)
      : null;
    if (!deadline) continue;

    const actDeadline10wd = addWorkingDays(deadline, 10); // ст. 10: плановая
    const actDeadline3wd = addWorkingDays(deadline, 3);   // ст. 10: внеплановая

    const diffDays = (actDeadline10wd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);

    // Проверка предупреждения (за N дней до срока)
    if (diffDays <= notifyBefore && diffDays >= 0) {
      const key = `juridical_persons|${row.id}|act_deadline_warning`;
      if (logKeySet.has(key)) continue;

      const chatIds = profileByDept[dept]
        ?.filter((p) => p.telegram_chat_id)
        .map((p) => p.telegram_chat_id) ?? [];

      const botToken = setting.telegram_bot_token || FALLBACK_BOT_TOKEN;
      if (!botToken || chatIds.length === 0) continue;

      const text = `
<b>⚠️ Напоминание о сроке акта (плановая проверка)</b>
🏢 Юр. лицо: ${row.name || '—'}
📋 № контрольно-наблюд. дела: ${row.control_case_number || row.control_case_raw || '—'}
🏛 Подразделение: ${dept}
📅 Срок предписания: ${formatDate(row.prescription_deadline)}
📅 Срок оформления акта (10 раб. дней): ${formatDate(actDeadline10wd.toISOString().split('T')[0])}
⏰ Осталось рабочих дней: ${Math.round(diffDays)}

Закон ПМР ст. 10: акт должен быть оформлен в течение 10 рабочих дней.
      `.trim();

      for (const chatId of chatIds) {
        const ok = await sendTelegramMessage(botToken, chatId, text);
        if (ok) {
          await supabase.from('notification_log').insert({
            entity_type: 'juridical_persons',
            entity_id: row.id,
            department: dept,
            notification_type: 'act_deadline_warning',
            telegram_chat_id: chatId,
          });
          sentCount += 1;
        }
      }
    }

    // Проверка просрочки
    if (actDeadline10wd < now) {
      const key = `juridical_persons|${row.id}|act_overdue`;
      if (logKeySet.has(key)) continue;

      const chatIds = profileByDept[dept]
        ?.filter((p) => p.telegram_chat_id)
        .map((p) => p.telegram_chat_id) ?? [];

      const botToken = setting.telegram_bot_token || FALLBACK_BOT_TOKEN;
      if (!botToken || chatIds.length === 0) continue;

      const text = `
<b>🚨 Просрочен срок оформления акта (плановая проверка)</b>
🏢 Юр. лицо: ${row.name || '—'}
📋 № контрольно-наблюд. дела: ${row.control_case_number || row.control_case_raw || '—'}
🏛 Подразделение: ${dept}
📅 Срок предписания: ${formatDate(row.prescription_deadline)}
📅 Срок оформления акта истёк: ${formatDate(actDeadline10wd.toISOString().split('T')[0])}

Закон ПМР ст. 10: срок оформления акта — 10 рабочих дней. Требуется срочное оформление.
      `.trim();

      for (const chatId of chatIds) {
        const ok = await sendTelegramMessage(botToken, chatId, text);
        if (ok) {
          await supabase.from('notification_log').insert({
            entity_type: 'juridical_persons',
            entity_id: row.id,
            department: dept,
            notification_type: 'act_overdue',
            telegram_chat_id: chatId,
          });
          sentCount += 1;
        }
      }
    }
  }

  /* ---------- 2. Многоэтажки: сроки актов ---------- */
  const { data: ab } = await supabase
    .from('apartment_buildings')
    .select('*')
    .not('prescription_deadline', 'is', null);

  for (const row of (ab ?? [])) {
    const dept = row.department;
    const setting = settingsMap[dept];
    if (!setting) continue;

    const notifyBefore = setting.notify_before_days ?? 2;
    const deadline = row.prescription_deadline
      ? new Date(row.prescription_deadline)
      : null;
    if (!deadline) continue;

    const actDeadline10wd = addWorkingDays(deadline, 10);

    const diffDays = (actDeadline10wd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);

    if (diffDays <= notifyBefore && diffDays >= 0) {
      const key = `apartment_buildings|${row.id}|act_deadline_warning`;
      if (logKeySet.has(key)) continue;

      const chatIds = profileByDept[dept]
        ?.filter((p) => p.telegram_chat_id)
        .map((p) => p.telegram_chat_id) ?? [];

      const botToken = setting.telegram_bot_token || FALLBACK_BOT_TOKEN;
      if (!botToken || chatIds.length === 0) continue;

      const text = `
<b>⚠️ Напоминание о сроке акта (плановая проверка)</b>
🏠 Многоэтажка: ${row.name || '—'}
🏠 Адрес: ${row.building_address || '—'}
🏛 Подразделение: ${dept}
📅 Срок предписания: ${formatDate(row.prescription_deadline)}
📅 Срок оформления акта (10 раб. дней): ${formatDate(actDeadline10wd.toISOString().split('T')[0])}
⏰ Осталось рабочих дней: ${Math.round(diffDays)}

Закон ПМР ст. 10: акт должен быть оформлен в течение 10 рабочих дней.
      `.trim();

      for (const chatId of chatIds) {
        const ok = await sendTelegramMessage(botToken, chatId, text);
        if (ok) {
          await supabase.from('notification_log').insert({
            entity_type: 'apartment_buildings',
            entity_id: row.id,
            department: dept,
            notification_type: 'act_deadline_warning',
            telegram_chat_id: chatId,
          });
          sentCount += 1;
        }
      }
    }

    if (actDeadline10wd < now) {
      const key = `apartment_buildings|${row.id}|act_overdue`;
      if (logKeySet.has(key)) continue;

      const chatIds = profileByDept[dept]
        ?.filter((p) => p.telegram_chat_id)
        .map((p) => p.telegram_chat_id) ?? [];

      const botToken = setting.telegram_bot_token || FALLBACK_BOT_TOKEN;
      if (!botToken || chatIds.length === 0) continue;

      const text = `
<b>🚨 Просрочен срок оформления акта (плановая проверка)</b>
🏠 Многоэтажка: ${row.name || '—'}
🏠 Адрес: ${row.building_address || '—'}
🏛 Подразделение: ${dept}
📅 Срок предписания: ${formatDate(row.prescription_deadline)}
📅 Срок оформления акта истёк: ${formatDate(actDeadline10wd.toISOString().split('T')[0])}

Закон ПМР ст. 10: срок оформления акта — 10 рабочих дней. Требуется срочное оформление.
      `.trim();

      for (const chatId of chatIds) {
        const ok = await sendTelegramMessage(botToken, chatId, text);
        if (ok) {
          await supabase.from('notification_log').insert({
            entity_type: 'apartment_buildings',
            entity_id: row.id,
            department: dept,
            notification_type: 'act_overdue',
            telegram_chat_id: chatId,
          });
          sentCount += 1;
        }
      }
    }
  }

  /* ---------- 3. Усиленный контроль ---------- */
  const { data: ic } = await supabase
    .from('juridical_persons')
    .select('*')
    .not('intensified_control_until', 'is', null);

  for (const row of (ic ?? [])) {
    const dept = row.department;
    const setting = settingsMap[dept];
    if (!setting) continue;

    const until = row.intensified_control_until
      ? new Date(row.intensified_control_until)
      : null;
    if (!until) continue;

    const diffDays = (until.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);

    // Предупреждение за 2 дня до окончания усиленного контроля
    if (diffDays <= 2 && diffDays >= 0) {
      const key = `juridical_persons|${row.id}|intensified_control`;
      if (logKeySet.has(key)) continue;

      const chatIds = profileByDept[dept]
        ?.filter((p) => p.telegram_chat_id)
        .map((p) => p.telegram_chat_id) ?? [];

      const botToken = setting.telegram_bot_token || FALLBACK_BOT_TOKEN;
      if (!botToken || chatIds.length === 0) continue;

      const text = `
<b>⚠️ Завершается усиленный режим контроля</b>
🏢 Юр. лицо: ${row.name || '—'}
🏛 Подразделение: ${dept}
📅 Усиленный контроль до: ${formatDate(until.toISOString().split('T')[0])}
⏰ Осталось дней: ${Math.round(diffDays)}

Закон ПМР ст. 8: усиленный режим контроля до 3 мес. (при повторных нарушениях — до 6 мес.).
      `.trim();

      for (const chatId of chatIds) {
        const ok = await sendTelegramMessage(botToken, chatId, text);
        if (ok) {
          await supabase.from('notification_log').insert({
            entity_type: 'juridical_persons',
            entity_id: row.id,
            department: dept,
            notification_type: 'intensified_control',
            telegram_chat_id: chatId,
          });
          sentCount += 1;
        }
      }
    }
  }

  console.log(`[DONE] Отправлено уведомлений: ${sentCount}`);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
