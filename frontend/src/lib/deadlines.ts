/**
 * ПожНадзор — «светофор» сроков и подсказки по нормам Закона ПМР
 * «О порядке проведения проверок при осуществлении государственного контроля
 * (надзора)» (ред. от 11.07.2026).
 *
 * Чистый модуль без обращений к БД: используется в реестрах и карточках.
 *
 * Правила «светофора»:
 *   КРАСНЫЙ:
 *     - срок предписания (prescription_deadline) истёк, нет внеплановой проверки
 *       исполнения (unscheduled_prescription_check), статус != resolved;
 *     - срок усиленного режима (enhanced_regime_1/2_until) истекает в ближайшие
 *       7 дней или уже истёк, а внеплановая проверка в период усиленного режима
 *       (enhanced_inspection_1/2_date) не проведена;
 *     - статус partially_resolved, но нет ни одной будущей контрольной даты
 *       (следующего этапа / срока исполнения).
 *   ЖЁЛТЫЙ:
 *     - до плановой проверки или срока предписания 8–30 дней (и ближе);
 *     - до окончания усиленного режима 8–30 дней без проведённой проверки;
 *     - статус in_progress дольше допустимого срока: плановая — 1 месяц,
 *       внеплановая — 15 рабочих дней (ст. 7).
 *   ЗЕЛЁНЫЙ:
 *     - статус resolved и нет активных будущих сроков усиленного режима
 *       без проведённой проверки.
 *   СЕРЫЙ (neutral): недостаточно данных.
 */

export type TrafficLight = 'red' | 'amber' | 'green' | 'neutral';

export type StatusCode = 'resolved' | 'in_progress' | 'partially_resolved' | 'unknown';

export interface DeadlineRecord {
  status_code?: string | null;
  /** Каноническое поле «Многоэтажек» */
  status_raw?: string | null;
  /** Старое/совместимое поле статуса */
  status?: string | null;
  /** Каноническое поле срока предписания «Многоэтажек» */
  prescription_due_date?: string | null;
  /** Срок предписания юр. лиц / совместимое представление */
  prescription_deadline?: string | null;
  unscheduled_prescription_check?: string | null;
  plan_event_date?: string | null;
  vmk_date?: string | null;
  enhanced_regime_1_until?: string | null;
  enhanced_regime_2_until?: string | null;
  enhanced_inspection_1_date?: string | null;
  enhanced_inspection_2_date?: string | null;
  /** Устаревшие названия колонок (совместимость) */
  intensified_control_until?: string | null;
  intensified_control_check?: string | null;
}

function statusTextOf(record: DeadlineRecord): string | null | undefined {
  return record.status_raw ?? record.status;
}

function prescriptionDeadlineOf(record: DeadlineRecord): string | null | undefined {
  return record.prescription_due_date ?? record.prescription_deadline;
}

export interface DeadlineReason {
  level: 'red' | 'amber' | 'green' | 'info';
  code: string;
  message: string;
  article?: string;
}

export interface TrafficLightResult {
  status: TrafficLight;
  label: string;
  reasons: DeadlineReason[];
  /** Ближайший срок (дней от сегодня; отрицательное — просрочено) */
  nearestDaysLeft: number | null;
}

export const TRAFFIC_LIGHT_META: Record<
  TrafficLight,
  { label: string; badgeClass: string; dotClass: string }
> = {
  red: {
    label: 'Красный',
    badgeClass: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-500/10 dark:text-red-300 dark:border-red-500/30',
    dotClass: 'bg-red-500',
  },
  amber: {
    label: 'Жёлтый',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    dotClass: 'bg-amber-500',
  },
  green: {
    label: 'Зелёный',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
    dotClass: 'bg-emerald-500',
  },
  neutral: {
    label: 'Нет данных',
    badgeClass: 'bg-ink-100 text-ink-600 border-ink-200 dark:bg-ink-800 dark:text-ink-300 dark:border-ink-700',
    dotClass: 'bg-ink-400',
  },
};

/* ========================================================================== */
/* Даты                                                                       */
/* ========================================================================== */

const MS_DAY = 86400000;

function parseDateOnly(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }
  const s = String(value).trim();
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const ru = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (ru) {
    const d = new Date(Number(ru[3]), Number(ru[2]) - 1, Number(ru[1]));
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Разница в календарных днях: to − from. */
export function diffDays(from: Date, to: Date): number {
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.round((b - a) / MS_DAY);
}

/** Рабочие дни (пн–пт, без учёта праздников — как в UI). */
export function addWorkingDays(start: Date, days: number): Date {
  const result = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) added += 1;
  }
  return result;
}

/** Календарный месяц вперёд (с ограничением числа дней в месяце). */
export function addMonths(start: Date, months: number): Date {
  const y = start.getFullYear();
  const m = start.getMonth() + months;
  const d = start.getDate();
  const lastDay = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(d, lastDay));
}

function fmt(date: Date): string {
  return date.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/* ========================================================================== */
/* Статусы                                                                    */
/* ========================================================================== */

/** Нормализация текста статуса (зеркало normalize_status_code из SQL). */
export function normalizeStatusCode(
  statusCode?: string | null,
  statusText?: string | null
): StatusCode {
  const known: StatusCode[] = ['resolved', 'in_progress', 'partially_resolved', 'unknown'];
  if (statusCode && known.includes(statusCode as StatusCode)) return statusCode as StatusCode;
  const text = String(statusText ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return 'unknown';
  const s = text.toLowerCase().replace(/ё/g, 'е');
  if (s.includes('не в полном объеме')) return 'partially_resolved';
  if (
    s.includes('нарушения устранены в полном объеме либо не выявлены') ||
    s === 'нарушения устранены'
  ) {
    return 'resolved';
  }
  if (s.includes('в стадии проверки') || s.includes('выявленные нарушения не устранены')) {
    return 'in_progress';
  }
  return 'unknown';
}

export const STATUS_LABELS: Record<StatusCode, string> = {
  resolved: 'Устранено / не выявлено',
  in_progress: 'В стадии проверки',
  partially_resolved: 'Устранено не в полном объёме',
  unknown: 'Не определён',
};

/* ========================================================================== */
/* Светофор                                                                   */
/* ========================================================================== */

/**
 * Оценка записи реестра юр. лиц (или многоэтажки — с доступными полями).
 * @param record поля записи
 * @param now текущая дата (для тестируемости)
 */
export function getTrafficLight(
  record: DeadlineRecord,
  now: Date = new Date()
): TrafficLightResult {
  const today = startOfDay(now);
  const reasons: DeadlineReason[] = [];
  let red = false;
  let amber = false;

  const code = normalizeStatusCode(record.status_code, statusTextOf(record));
  const deadline = parseDateOnly(prescriptionDeadlineOf(record));
  const followup = parseDateOnly(record.unscheduled_prescription_check);
  const plan = parseDateOnly(record.plan_event_date);
  const vmk = parseDateOnly(record.vmk_date);

  const r1 = parseDateOnly(record.enhanced_regime_1_until ?? record.intensified_control_until);
  const r2 = parseDateOnly(record.enhanced_regime_2_until);
  const i1 = parseDateOnly(record.enhanced_inspection_1_date ?? record.intensified_control_check);
  const i2 = parseDateOnly(record.enhanced_inspection_2_date);

  const days: number[] = [];
  const noteDays = (d: number | null) => {
    if (d != null) days.push(d);
  };

  /* ---------- КРАСНЫЙ ---------- */

  // 1. Просрочен срок предписания, нет внеплановой проверки исполнения, статус не resolved
  if (deadline && code !== 'resolved') {
    const d = diffDays(today, deadline);
    if (d < 0 && !followup) {
      red = true;
      reasons.push({
        level: 'red',
        code: 'prescription_overdue',
        article: '10',
        message: `Срок исполнения предписания истёк ${fmt(deadline)} (${Math.abs(d)} дн. назад), внеплановая проверка исполнения не назначена.`,
      });
    }
  }

  // 2. Усиленный режим: срок истекает ≤ 7 дней или истёк, проверка не проведена
  const regimes: { level: 1 | 2; until: Date | null; inspection: Date | null }[] = [
    { level: 1, until: r1, inspection: i1 },
    { level: 2, until: r2, inspection: i2 },
  ];
  for (const { level, until, inspection } of regimes) {
    if (!until || inspection) continue;
    const d = diffDays(today, until);
    if (d < 0) {
      red = true;
      reasons.push({
        level: 'red',
        code: `enhanced_${level}_overdue`,
        article: '8',
        message: `Усиленный режим (${level === 1 ? 'I' : 'II'} этап) истёк ${fmt(until)}, внеплановая проверка не проведена.`,
      });
    } else if (d <= 7) {
      red = true;
      reasons.push({
        level: 'red',
        code: `enhanced_${level}_expiring`,
        article: '8',
        message: `Усиленный режим (${level === 1 ? 'I' : 'II'} этап) заканчивается ${fmt(until)} (через ${d} дн.), внеплановая проверка не проведена.`,
      });
    } else if (d <= 30) {
      amber = true;
      reasons.push({
        level: 'amber',
        code: `enhanced_${level}_soon`,
        article: '8',
        message: `Усиленный режим (${level === 1 ? 'I' : 'II'} этап) заканчивается ${fmt(until)} (через ${d} дн.) — запланируйте внеплановую проверку.`,
      });
    }
  }

  // 3. partially_resolved без следующего этапа / будущего срока
  if (code === 'partially_resolved') {
    const futureDates = [deadline, followup, plan, r1, r2, i1, i2].filter(
      (d): d is Date => d != null && diffDays(today, d) >= 0
    );
    if (futureDates.length === 0) {
      red = true;
      reasons.push({
        level: 'red',
        code: 'partially_resolved_no_next_stage',
        article: '8',
        message: 'Нарушения устранены не в полном объёме, но следующий этап контроля / будущий срок не назначен.',
      });
    }
  }

  /* ---------- ЖЁЛТЫЙ ---------- */

  // 4. Ближайшие плановая проверка / срок предписания (≤ 30 дней)
  if (plan && code !== 'resolved') {
    const d = diffDays(today, plan);
    if (d >= 0 && d <= 30) {
      amber = true;
      reasons.push({
        level: 'amber',
        code: 'plan_soon',
        article: '7',
        message: `Плановая проверка ${fmt(plan)} (через ${d} дн.).`,
      });
      noteDays(d);
    } else if (d < 0 && code === 'in_progress') {
      // Просрочка плановой проверки при незавершённой работе — тоже сигнал
      amber = true;
      reasons.push({
        level: 'amber',
        code: 'plan_past_in_progress',
        article: '7',
        message: `Дата плановой проверки ${fmt(plan)} прошла, статус «в стадии проверки».`,
      });
    }
  }

  if (deadline && code !== 'resolved') {
    const d = diffDays(today, deadline);
    if (d >= 0 && d <= 30) {
      amber = true;
      reasons.push({
        level: 'amber',
        code: 'prescription_soon',
        article: '10',
        message: `Срок исполнения предписания ${fmt(deadline)} (через ${d} дн.).`,
      });
      noteDays(d);
    }
  }

  // 5. in_progress дольше допустимого срока (ст. 7)
  if (code === 'in_progress') {
    const unscheduledStart = followup;
    const plannedStart = plan ?? vmk;
    if (unscheduledStart) {
      const limit = addWorkingDays(unscheduledStart, 15);
      const d = diffDays(today, limit);
      if (d < 0) {
        amber = true;
        reasons.push({
          level: 'amber',
          code: 'in_progress_unscheduled_overdue',
          article: '7',
          message: `Внеплановая проверка (с ${fmt(unscheduledStart)}) длится дольше 15 рабочих дней (лимит до ${fmt(limit)}).`,
        });
      }
    } else if (plannedStart) {
      const limit = addMonths(plannedStart, 1);
      const d = diffDays(today, limit);
      if (d < 0) {
        amber = true;
        reasons.push({
          level: 'amber',
          code: 'in_progress_plan_overdue',
          article: '7',
          message: `Плановая проверка (с ${fmt(plannedStart)}) длится дольше 1 месяца (лимит до ${fmt(limit)}).`,
        });
      }
    }
  }

  /* ---------- ЗЕЛЁНЫЙ / итог ---------- */

  // Активный будущий срок усиленного режима без проведённой проверки
  // не даёт «зелёный» даже при статусе resolved.
  const activeFutureRegime = regimes.some(({ until, inspection }) => {
    if (!until || inspection) return false;
    return diffDays(today, until) >= 0;
  });

  if (!red && !amber && code === 'resolved' && !activeFutureRegime) {
    reasons.push({
      level: 'green',
      code: 'resolved',
      message: 'Нарушения устранены (либо не выявлены), активных сроков усиленного режима нет.',
    });
  } else if (!red && !amber && code === 'resolved' && activeFutureRegime) {
    reasons.push({
      level: 'info',
      code: 'resolved_with_future_regime',
      article: '8',
      message: 'Нарушения устранены, но действует будущий срок усиленного режима без проведённой проверки.',
    });
  }

  let status: TrafficLight = 'neutral';
  if (red) status = 'red';
  else if (amber) status = 'amber';
  else if (code === 'resolved' && !activeFutureRegime) status = 'green';

  const nearestDaysLeft = days.length > 0 ? Math.min(...days) : null;

  return {
    status,
    label: TRAFFIC_LIGHT_META[status].label,
    reasons,
    nearestDaysLeft,
  };
}

/* ========================================================================== */
/* Подсказки по статьям Закона (не блокируют сохранение)                      */
/* ========================================================================== */

export interface ArticleHint {
  article: '7' | '7-1' | '8' | '10';
  level: 'info' | 'warning';
  text: string;
}

/**
 * Нормативные подсказки к карточке проверки: ст. 7, 7-1, 8, 10.
 * Носят рекомендательный характер и не мешают сохранению.
 */
export function getArticleHints(
  record: DeadlineRecord & {
    violations_found?: number | null;
    violations_fixed?: number | null;
    violations_resolved?: number | null;
  },
  now: Date = new Date()
): ArticleHint[] {
  const today = startOfDay(now);
  const hints: ArticleHint[] = [];
  const code = normalizeStatusCode(record.status_code, statusTextOf(record));
  const deadline = parseDateOnly(prescriptionDeadlineOf(record));
  const plan = parseDateOnly(record.plan_event_date);
  const followup = parseDateOnly(record.unscheduled_prescription_check);
  const vmk = parseDateOnly(record.vmk_date);
  const r1 = parseDateOnly(record.enhanced_regime_1_until ?? record.intensified_control_until);
  const r2 = parseDateOnly(record.enhanced_regime_2_until);

  // ст. 7 — сроки проведения проверок
  hints.push({
    article: '7',
    level: 'info',
    text: 'Ст. 7: плановая проверка проводится не более 1 месяца; внеплановая — не более 15 рабочих дней.',
  });
  if (code === 'in_progress') {
    if (followup) {
      const limit = addWorkingDays(followup, 15);
      if (diffDays(today, limit) < 0) {
        hints.push({
          article: '7',
          level: 'warning',
          text: `Ст. 7: внеплановая проверка с ${fmt(followup)} превысила 15 рабочих дней (лимит до ${fmt(limit)}).`,
        });
      }
    } else if (plan ?? vmk) {
      const start = (plan ?? vmk)!;
      const limit = addMonths(start, 1);
      if (diffDays(today, limit) < 0) {
        hints.push({
          article: '7',
          level: 'warning',
          text: `Ст. 7: плановая проверка с ${fmt(start)} превысила 1 месяц (лимит до ${fmt(limit)}).`,
        });
      }
    }
  }

  // ст. 7-1 — уведомление прокуратуры
  if (followup) {
    hints.push({
      article: '7-1',
      level: 'info',
      text: 'Ст. 7-1: о проведении внеплановой проверки Прокуратура уведомляется в день подписания приказа (распоряжения).',
    });
  } else {
    hints.push({
      article: '7-1',
      level: 'info',
      text: 'Ст. 7-1: при назначении внеплановой проверки уведомите Прокуратуру в день подписания приказа.',
    });
  }

  // ст. 8 — периодичность и усиленный режим
  hints.push({
    article: '8',
    level: 'info',
    text: 'Ст. 8: плановые проверки — не чаще 1 раза в 3 года; усиленный режим контроля — до 3 месяцев, при повторных нарушениях — до 6 месяцев.',
  });
  if (r2) {
    hints.push({
      article: '8',
      level: 'info',
      text: 'Ст. 8: II этап усиленного режима (повторные нарушения) — не более 6 месяцев; проверьте срок и проведение внеплановой проверки.',
    });
  } else if (r1) {
    hints.push({
      article: '8',
      level: 'info',
      text: 'Ст. 8: I этап усиленного режима — до 3 месяцев; проверьте срок и проведение внеплановой проверки.',
    });
  }

  // ст. 10 — акт и его вручение
  if (deadline) {
    const planAct = addWorkingDays(deadline, 10);
    const unschedAct = addWorkingDays(deadline, 3);
    const receipt = addWorkingDays(deadline, 3);
    const mail = addWorkingDays(deadline, 5);
    hints.push({
      article: '10',
      level: diffDays(today, planAct) < 0 && code !== 'resolved' ? 'warning' : 'info',
      text: `Ст. 10: акт плановой проверки — 10 раб. дней (до ${fmt(planAct)}), внеплановой — 3 раб. дня (до ${fmt(unschedAct)}).`,
    });
    hints.push({
      article: '10',
      level: 'info',
      text: `Ст. 10: вручение акта под расписку — 3 раб. дня (до ${fmt(receipt)}), направление по почте — 5 раб. дней (до ${fmt(mail)}).`,
    });
  } else {
    hints.push({
      article: '10',
      level: 'info',
      text: 'Ст. 10: акт плановой проверки — 10 раб. дней, внеплановой — 3 раб. дня; вручение — 3 раб. дня, по почте — 5 раб. дней.',
    });
  }

  return hints;
}
