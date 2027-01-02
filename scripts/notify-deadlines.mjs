/**
 * notify-deadlines.mjs
 * Проверяет приближающиеся сроки актов проверок и этапов усиленного режима
 * и отправляет уведомления в Telegram.
 *
 * Запуск:  node scripts/notify-deadlines.mjs
 * Переменные окружения:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *   TELEGRAM_BOT_TOKEN (общий, если не указан в notification_settings)
 *
 * Нормы (Закон ПМР, ред. от 11.07.2026):
 *   ст. 10 — акт плановой проверки 10 раб. дней, внеплановой — 3 раб. дня;
 *   ст. 8  — усиленный режим: I-перевод на 3 мес. со дня внеплановой проверки
 *            исполнения предписания, затем II-перевод — ещё на 3 мес.;
 *            этап закрывается только проверкой в окне этапа.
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

const MS_DAY = 86400000;

function addWorkingDays(date, days) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate());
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

function parseDateOnly(value) {
  if (!value) return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function dayNum(d) {
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_DAY);
}

function isoDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addMonths(date, months) {
  const y = date.getFullYear();
  const m = date.getMonth() + months;
  const d = date.getDate();
  const lastDay = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d, lastDay));
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = parseDateOnly(dateStr);
  if (!d || isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function statusCodeOf(row) {
  const known = ['resolved', 'in_progress', 'partially_resolved', 'unknown'];
  if (row.status_code && known.includes(row.status_code)) return row.status_code;
  const text = String(row.status_raw ?? row.status ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е');
  if (!text) return 'unknown';
  if (text.includes('не в полном объеме')) return 'partially_resolved';
  if (
    text.includes('нарушения устранены в полном объеме либо не выявлены') ||
    text === 'нарушения устранены'
  ) {
    return 'resolved';
  }
  if (text.includes('в стадии проверки') || text.includes('выявленные нарушения не устранены')) {
    return 'in_progress';
  }
  return 'unknown';
}

/**
 * Этапы усиленного режима:
 *   I — база = дата внеплановой проверки исполнения предписания,
 *       срок = enhanced_regime_1_until, проверка = enhanced_inspection_1_date;
 *   II — база = I-перевод, срок = enhanced_regime_2_until,
 *       проверка = enhanced_inspection_2_date.
 * Этап закрыт только проверкой в окне [база; срок перевода].
 */
function getEnhancedStages(row, today) {
  const base = parseDateOnly(row.unscheduled_prescription_check);
  const r1 = parseDateOnly(row.enhanced_regime_1_until ?? row.intensified_control_until);
  const r2 = parseDateOnly(row.enhanced_regime_2_until);
  const i1 = parseDateOnly(row.enhanced_inspection_1_date ?? row.intensified_control_check);
  const i2 = parseDateOnly(row.enhanced_inspection_2_date);
  const todayNum = dayNum(today);

  const build = (level, start, until, inspection) => {
    if (!until) return null;
    const untilNum = dayNum(until);
    const startNum = start ? dayNum(start) : null;
    const inspNum = inspection ? dayNum(inspection) : null;
    const valid =
      inspNum != null &&
      inspNum <= untilNum &&
      (startNum == null || (untilNum >= startNum && inspNum >= startNum));
    return {
      level,
      start,
      until,
      inspection,
      valid,
      daysLeft: untilNum - todayNum,
    };
  };

  return {
    base,
    stage1: build(1, base, r1, i1),
    stage2: build(2, r1, r2, i2),
  };
}

/**
 * Полная выборка с пагинацией по range (PostgREST отдаёт не больше max-rows
 * за запрос, поэтому одиночный select('*') обрезал бы реестр).
 */
async function fetchAllRows(table, select = '*') {
  const pageSize = 1000;
  const build = () =>
    supabase.from(table).select(select).order('id', { ascending: true });

  const first = await build().range(0, pageSize - 1);
  if (first.error) throw first.error;
  const all = [...(first.data ?? [])];
  if (all.length === 0) return all;

  const step = all.length;
  let from = step;
  while (true) {
    const res = await build().range(from, from + pageSize - 1);
    if (res.error) throw res.error;
    const rows = res.data ?? [];
    all.push(...rows);
    if (rows.length < step) break;
    from += step;
    if (from > 5_000_000) break;
  }
  return all;
}

async function sendTelegramMessage(botToken, chatId, text) {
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
  } catch (err) {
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

  const settingsMap = {};
  (settings ?? []).forEach((s) => {
    settingsMap[s.department] = s;
  });

  // Загружаем профили с telegram_chat_id
  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, department, role, telegram_chat_id');

  const profileByDept = {};
  (profiles ?? []).forEach((p) => {
    if (!profileByDept[p.department]) profileByDept[p.department] = [];
    profileByDept[p.department].push(p);
  });

  // Загружаем уже отправленные уведомления (чтобы не дублировать)
  const log = await fetchAllRows(
    'notification_log',
    'id, entity_type, entity_id, notification_type'
  );

  const logKeySet = new Set();
  (log ?? []).forEach((l) => {
    logKeySet.add(`${l.entity_type}|${l.entity_id}|${l.notification_type}`);
  });

  let sentCount = 0;

  async function dispatch({ dept, entityType, entityId, type, text }) {
    const key = `${entityType}|${entityId}|${type}`;
    if (logKeySet.has(key)) return 0;
    const setting = settingsMap[dept];
    if (!setting) return 0;
    const chatIds =
      (profileByDept[dept] ?? [])
        .filter((p) => p.telegram_chat_id)
        .map((p) => p.telegram_chat_id) ?? [];
    const botToken = setting.telegram_bot_token || FALLBACK_BOT_TOKEN;
    if (!botToken || chatIds.length === 0) return 0;

    let sent = 0;
    for (const chatId of chatIds) {
      const ok = await sendTelegramMessage(botToken, chatId, text);
      if (ok) {
        await supabase.from('notification_log').insert({
          entity_type: entityType,
          entity_id: entityId,
          department: dept,
          notification_type: type,
          telegram_chat_id: chatId,
        });
        sent += 1;
      }
    }
    if (sent > 0) logKeySet.add(key);
    return sent;
  }

  /**
   * Обработка реестра: сроки актов по предписанию и этапы усиленного режима.
   * @param {'juridical_persons'|'apartment_buildings'} entityType
   */
  async function processRegistry(entityType, rows) {
    for (const row of rows ?? []) {
      const dept = row.department;
      const setting = settingsMap[dept];
      if (!setting) continue;

      const notifyBefore = Number.isFinite(Number(setting.notify_before_days))
        ? Number(setting.notify_before_days)
        : 2;
      const statusCode = statusCodeOf(row);
      const deadlineStr = row.prescription_deadline ?? row.prescription_due_date ?? null;
      const deadline = parseDateOnly(deadlineStr);

      const entityLines =
        entityType === 'juridical_persons'
          ? [
              `🏢 Юр. лицо: ${row.name || '—'}`,
              `📋 № контрольно-наблюд. дела: ${
                row.control_case_number || row.control_case_raw || '—'
              }`,
            ]
          : [
              `🏠 Многоэтажка: ${row.name || row.management_org_info || '—'}`,
              `🏠 Адрес: ${row.building_address || '—'}`,
            ];

      /* ---------- Сроки актов (ст. 10) ---------- */
      if (deadline && statusCode !== 'resolved') {
        const isUnscheduled = Boolean(parseDateOnly(row.unscheduled_prescription_check));
        const actDays = isUnscheduled ? 3 : 10;
        const actKind = isUnscheduled ? 'внеплановая проверка' : 'плановая проверка';
        const actDeadline = addWorkingDays(deadline, actDays);
        const diff = dayNum(actDeadline) - dayNum(now);

        if (diff <= notifyBefore && diff >= 0) {
          const text = [
            `<b>⚠️ Напоминание о сроке акта (${actKind})</b>`,
            ...entityLines,
            `🏛 Подразделение: ${dept}`,
            `📅 Срок предписания: ${formatDate(deadlineStr)}`,
            `📅 Срок оформления акта (${actDays} раб. ${actDays === 3 ? 'дня' : 'дней'}): ${formatDate(
              isoDate(actDeadline)
            )}`,
            `⏰ Осталось дней: ${diff}`,
            '',
            `Закон ПМР ст. 10: акт ${isUnscheduled ? 'внеплановой проверки — 3 раб. дня' : 'плановой проверки — 10 раб. дней'}.`,
          ].join('\n');

          sentCount += await dispatch({
            dept,
            entityType,
            entityId: row.id,
            type: 'act_deadline_warning',
            text,
          });
        }

        if (dayNum(actDeadline) < dayNum(now)) {
          const text = [
            `<b>🚨 Просрочен срок оформления акта (${actKind})</b>`,
            ...entityLines,
            `🏛 Подразделение: ${dept}`,
            `📅 Срок предписания: ${formatDate(deadlineStr)}`,
            `📅 Срок оформления акта истёк: ${formatDate(isoDate(actDeadline))}`,
            '',
            `Закон ПМР ст. 10: срок оформления акта — ${actDays} раб. ${actDays === 3 ? 'дня' : 'дней'}. Требуется срочное оформление.`,
          ].join('\n');

          sentCount += await dispatch({
            dept,
            entityType,
            entityId: row.id,
            type: 'act_overdue',
            text,
          });
        }
      }

      /* ---------- Усиленный режим (ст. 8): I и II этапы ---------- */
      const { stage1, stage2 } = getEnhancedStages(row, now);
      for (const stage of [stage1, stage2]) {
        if (!stage || stage.valid) continue;
        // Напоминаем заранее (в пределах notify_before_days до конца этапа).
        // Давно истёкшие этапы не рассылаем, чтобы не заваливать чат историей.
        if (stage.daysLeft < 0 || stage.daysLeft > notifyBefore) continue;

        const label = stage.level === 1 ? 'I' : 'II';
        const text = [
          `<b>⚠️ Завершается усиленный режим контроля (${label} этап)</b>`,
          ...entityLines,
          `🏛 Подразделение: ${dept}`,
          stage.start
            ? `📅 Начало этапа: ${formatDate(isoDate(stage.start))}`
            : `📅 Начало этапа: не указано`,
          `📅 ${label}-перевод (усиленный режим до): ${formatDate(isoDate(stage.until))}`,
          `⏰ Осталось дней: ${stage.daysLeft}`,
          stage.inspection
            ? `⚠️ Проверка ${formatDate(isoDate(stage.inspection))} вне периода этапа — этап не закрыт.`
            : '⚠️ Внеплановая проверка в период этапа не проведена.',
          '',
          'Закон ПМР ст. 8: усиленный режим — I-перевод на 3 мес. со дня внеплановой проверки исполнения предписания, затем II-перевод — ещё на 3 мес.',
        ].join('\n');

        sentCount += await dispatch({
          dept,
          entityType,
          entityId: row.id,
          type: `enhanced_${stage.level}_warning`,
          text,
        });
      }
    }
  }

  /* 1. Юр. лица */
  const jp = await fetchAllRows('juridical_persons');
  await processRegistry('juridical_persons', jp);

  /* 2. Многоэтажки (совместимое представление; select('*') работает и до миграции 007) */
  const ab = await fetchAllRows('apartment_buildings');
  await processRegistry('apartment_buildings', ab);

  console.log(`[DONE] Отправлено уведомлений: ${sentCount}`);
}

main().catch((err) => {
  console.error('[FATAL]', err);
  process.exit(1);
});
