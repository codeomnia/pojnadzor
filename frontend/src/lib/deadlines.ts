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
 *     - усиленный режим: I-перевод — 3 мес. со дня внеплановой проверки
 *       исполнения предписания, затем II-перевод — ещё 3 мес. со дня I-перевода;
 *       красный — превышение 3-месячного лимита этапа, дата перевода не позже
 *       начала этапа, просрочка незакрытого этапа (срок истёк), а также
 *       внеплановая проверка (I-дата/II-дата) вне окна своего этапа;
 *     - статус partially_resolved, но нет ни одной будущей контрольной даты
 *       (следующего этапа / срока исполнения).
 *   ЖЁЛТЫЙ:
 *     - до плановой проверки или срока предписания 8–30 дней (и ближе);
 *     - до окончания незакрытого этапа усиленного режима 8–30 дней;
 *     - структурные несостыковки усиленного режима: II-перевод без I-перевода,
 *       I/II-дата без соответствующего перевода, II-дата без I-даты;
 *     - статус in_progress дольше допустимого срока: плановая — 1 месяц,
 *       внеплановая — 15 рабочих дней (ст. 7).
 *   ЗЕЛЁНЫЙ:
 *     - статус resolved и нет активных (незакрытых) этапов усиленного режима.
 *   СЕРЫЙ (neutral): недостаточно данных.
 *
 * Этап усиленного режима считается закрытым только действительной внеплановой
 * проверкой в окне этапа: [начало этапа; срок перевода].
 * Для I этапа начало — дата внеплановой проверки исполнения предписания
 * (unscheduled_prescription_check), срок — enhanced_regime_1_until, проверка —
 * enhanced_inspection_1_date. Для II этапа начало — I-перевод, срок —
 * enhanced_regime_2_until, проверка — enhanced_inspection_2_date.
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

/** ISO-дата (YYYY-MM-DD) из строки/даты; null для пустых/некорректных значений. */
export function toIsoDate(value: string | Date | null | undefined): string | null {
  const d = parseDateOnly(value);
  if (!d) return null;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Календарные месяцы вперёд от ISO-даты (с ограничением дня месяца). */
export function addMonthsToIso(
  value: string | Date | null | undefined,
  months: number
): string | null {
  const d = parseDateOnly(value);
  if (!d) return null;
  return toIsoDate(addMonths(d, months));
}

/** Дата в формате дд.мм.гггг (или «—»). */
export function formatDateOnly(value: string | Date | null | undefined): string {
  const d = parseDateOnly(value);
  return d ? fmt(d) : '—';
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
/* Усиленный режим (I-перевод 3 мес. → II-перевод 3 мес.)                     */
/* ========================================================================== */

/** Нормативная длительность каждого этапа усиленного режима, месяцев. */
export const ENHANCED_STAGE_MONTHS = 3;

export interface EnhancedStage {
  level: 1 | 2;
  /** Начало этапа: I — внеплановая проверка исполнения предписания, II — I-перевод. */
  start: Date | null;
  /** Нормативный предел этапа: start + 3 месяца. */
  limit: Date | null;
  /** Срок усиленного режима (I-перевод / II-перевод). */
  until: Date | null;
  /** Внеплановая проверка в период усиленного режима (I-дата / II-дата). */
  inspection: Date | null;
  /** Срок перевода превышает 3-месячный лимит этапа. */
  limitExceeded: boolean;
  /** Срок перевода задан не позже начала этапа. */
  notAfterStart: boolean;
  /** Проверка проведена в окне этапа [start; until] и закрывает этап. */
  inspectionValid: boolean;
  /** Проверка задана, но вне окна этапа. */
  inspectionOutOfWindow: boolean;
  /** Этап идёт: срок не истёк, действительной проверки нет. */
  active: boolean;
  /** Этап просрочен: срок истёк, действительной проверки нет. */
  overdue: boolean;
}

export interface EnhancedStages {
  base: Date | null;
  stage1: EnhancedStage;
  stage2: EnhancedStage;
}

export interface EnhancedIssue {
  level: 'red' | 'amber' | 'info';
  code: string;
  message: string;
}

function buildEnhancedStage(
  level: 1 | 2,
  start: Date | null,
  until: Date | null,
  inspection: Date | null,
  today: Date
): EnhancedStage {
  const limit = start ? addMonths(start, ENHANCED_STAGE_MONTHS) : null;
  const limitExceeded = !!(until && limit && diffDays(limit, until) > 0);
  const notAfterStart = !!(until && start && diffDays(start, until) <= 0);
  const inspectionValid = !!(
    until &&
    inspection &&
    diffDays(inspection, until) >= 0 &&
    (!start || (diffDays(start, until) >= 0 && diffDays(start, inspection) >= 0))
  );
  const inspectionOutOfWindow = !!inspection && !inspectionValid;
  const active = !!until && !inspectionValid && diffDays(today, until) >= 0;
  const overdue = !!until && !inspectionValid && diffDays(today, until) < 0;
  return {
    level,
    start,
    limit,
    until,
    inspection,
    limitExceeded,
    notAfterStart,
    inspectionValid,
    inspectionOutOfWindow,
    active,
    overdue,
  };
}

/** Этапы усиленного режима с расчётом окон, лимитов и статусов. */
export function getEnhancedStages(
  record: DeadlineRecord,
  now: Date = new Date()
): EnhancedStages {
  const today = startOfDay(now);
  const base = parseDateOnly(record.unscheduled_prescription_check);
  const r1 = parseDateOnly(record.enhanced_regime_1_until ?? record.intensified_control_until);
  const r2 = parseDateOnly(record.enhanced_regime_2_until);
  const i1 = parseDateOnly(
    record.enhanced_inspection_1_date ?? record.intensified_control_check
  );
  const i2 = parseDateOnly(record.enhanced_inspection_2_date);
  return {
    base,
    stage1: buildEnhancedStage(1, base, r1, i1, today),
    stage2: buildEnhancedStage(2, r1, r2, i2, today),
  };
}

/** Есть ли у записи активный (идущий, незакрытый) этап усиленного режима. */
export function isEnhancedStageActive(
  record: DeadlineRecord,
  now: Date = new Date()
): boolean {
  const { stage1, stage2 } = getEnhancedStages(record, now);
  return stage1.active || stage2.active;
}

/** Проверка сроков и структуры усиленного режима (для подсказок и светофора). */
export function validateEnhancedDates(
  record: DeadlineRecord,
  now: Date = new Date()
): EnhancedIssue[] {
  const { base, stage1, stage2 } = getEnhancedStages(record, now);
  const issues: EnhancedIssue[] = [];
  const r1 = stage1.until;
  const r2 = stage2.until;
  const i1 = stage1.inspection;
  const i2 = stage2.inspection;

  /* ---- I этап ---- */
  if (r1 && !base) {
    issues.push({
      level: 'info',
      code: 'enhanced_1_no_base',
      message:
        'Не указана дата внеплановой проверки исполнения предписания — от неё отсчитывается 3-месячный срок I-перевода.',
    });
  }
  if (base && r1 && stage1.notAfterStart) {
    issues.push({
      level: 'red',
      code: 'enhanced_1_not_after_base',
      message: `I-перевод (${fmt(r1)}) должен быть позже даты внеплановой проверки исполнения предписания (${fmt(base)}).`,
    });
  } else if (base && r1 && stage1.limitExceeded && stage1.limit) {
    issues.push({
      level: 'red',
      code: 'enhanced_1_limit_exceeded',
      message: `I-перевод (${fmt(r1)}) превышает 3 месяца с даты внеплановой проверки (${fmt(base)}) — предельная дата ${fmt(stage1.limit)}.`,
    });
  }
  if (i1 && !r1) {
    issues.push({
      level: 'amber',
      code: 'enhanced_1_inspection_without_transfer',
      message: 'Указана I-дата проверки, но не указан I-перевод (усиленный режим до).',
    });
  }
  if (i1 && stage1.inspectionOutOfWindow) {
    if (r1 && diffDays(r1, i1) > 0) {
      issues.push({
        level: 'red',
        code: 'enhanced_1_inspection_after_until',
        message: `I-дата (${fmt(i1)}) позже окончания I-перевода (${fmt(r1)}) — вне периода усиленного режима.`,
      });
    } else if (base && diffDays(i1, base) > 0) {
      issues.push({
        level: 'red',
        code: 'enhanced_1_inspection_before_base',
        message: `I-дата (${fmt(i1)}) раньше даты внеплановой проверки исполнения предписания (${fmt(base)}) — вне периода усиленного режима.`,
      });
    }
  }

  /* ---- II этап ---- */
  if (r2 && !r1) {
    issues.push({
      level: 'amber',
      code: 'enhanced_2_without_1',
      message: 'Указан II-перевод, но не указан I-перевод.',
    });
  }
  if (i2 && !r2) {
    issues.push({
      level: 'amber',
      code: 'enhanced_2_inspection_without_transfer',
      message: 'Указана II-дата проверки, но не указан II-перевод.',
    });
  } else if (i2 && !i1) {
    issues.push({
      level: 'amber',
      code: 'enhanced_2_inspection_without_1',
      message: 'Указана II-дата проверки, но не указана I-дата.',
    });
  }
  if (r1 && r2 && stage2.notAfterStart) {
    issues.push({
      level: 'red',
      code: 'enhanced_2_not_after_1',
      message: `II-перевод (${fmt(r2)}) должен быть позже окончания I-перевода (${fmt(r1)}).`,
    });
  } else if (r1 && r2 && stage2.limitExceeded && stage2.limit) {
    issues.push({
      level: 'red',
      code: 'enhanced_2_limit_exceeded',
      message: `II-перевод (${fmt(r2)}) превышает 3 месяца с даты I-перевода (${fmt(r1)}) — предельная дата ${fmt(stage2.limit)}.`,
    });
  }
  if (i2 && stage2.inspectionOutOfWindow) {
    if (r2 && diffDays(r2, i2) > 0) {
      issues.push({
        level: 'red',
        code: 'enhanced_2_inspection_after_until',
        message: `II-дата (${fmt(i2)}) позже окончания II-перевода (${fmt(r2)}) — вне периода усиленного режима.`,
      });
    } else if (r1 && diffDays(i2, r1) > 0) {
      issues.push({
        level: 'red',
        code: 'enhanced_2_inspection_before_1',
        message: `II-дата (${fmt(i2)}) раньше окончания I-перевода (${fmt(r1)}) — вне периода усиленного режима.`,
      });
    }
  }
  if (i1 && i2 && diffDays(i2, i1) > 0) {
    issues.push({
      level: 'amber',
      code: 'enhanced_2_inspection_before_1_inspection',
      message: `II-дата (${fmt(i2)}) раньше I-даты (${fmt(i1)}).`,
    });
  }

  return issues;
}

/** Просрочен акт по предписанию: срок истёк, статус не resolved, нет внеплановой проверки исполнения. */
export function isOverdueAct(record: DeadlineRecord, now: Date = new Date()): boolean {
  const today = startOfDay(now);
  const code = normalizeStatusCode(record.status_code, statusTextOf(record));
  if (code === 'resolved') return false;
  const deadline = parseDateOnly(prescriptionDeadlineOf(record));
  if (!deadline) return false;
  if (parseDateOnly(record.unscheduled_prescription_check)) return false;
  return diffDays(today, deadline) < 0;
}

/** Акт «на контроле»: до срока предписания осталось ≤ 2 дней (в пределах ±2 дней), статус не resolved. */
export function isWarningAct(record: DeadlineRecord, now: Date = new Date()): boolean {
  const today = startOfDay(now);
  const code = normalizeStatusCode(record.status_code, statusTextOf(record));
  if (code === 'resolved') return false;
  const deadline = parseDateOnly(prescriptionDeadlineOf(record));
  if (!deadline) return false;
  const d = diffDays(today, deadline);
  return d >= -2 && d <= 2;
}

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

  const enhanced = getEnhancedStages(record, now);
  const r1 = enhanced.stage1.until;
  const r2 = enhanced.stage2.until;
  const i1 = enhanced.stage1.inspection;
  const i2 = enhanced.stage2.inspection;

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

  // 2. Усиленный режим: нарушения сроков/структуры (окна этапов, лимит 3 мес.)
  for (const issue of validateEnhancedDates(record, now)) {
    if (issue.level === 'red') {
      red = true;
      reasons.push({ level: 'red', code: issue.code, article: '8', message: issue.message });
    } else if (issue.level === 'amber') {
      amber = true;
      reasons.push({ level: 'amber', code: issue.code, article: '8', message: issue.message });
    } else {
      reasons.push({ level: 'info', code: issue.code, article: '8', message: issue.message });
    }
  }

  // Этапы усиленного режима: срок истекает ≤ 7 дней или истёк, а этап не закрыт
  // действительной внеплановой проверкой в окне этапа.
  const regimes = [enhanced.stage1, enhanced.stage2];
  for (const stage of regimes) {
    const { level, until } = stage;
    if (!until || stage.inspectionValid) continue;
    const d = diffDays(today, until);
    const label = level === 1 ? 'I' : 'II';
    if (d < 0) {
      red = true;
      reasons.push({
        level: 'red',
        code: `enhanced_${level}_overdue`,
        article: '8',
        message: `Усиленный режим (${label} этап) истёк ${fmt(until)}, внеплановая проверка в период этапа не проведена.`,
      });
    } else if (d <= 7) {
      red = true;
      noteDays(d);
      reasons.push({
        level: 'red',
        code: `enhanced_${level}_expiring`,
        article: '8',
        message: `Усиленный режим (${label} этап) заканчивается ${fmt(until)} (через ${d} дн.), внеплановая проверка в период этапа не проведена.`,
      });
    } else if (d <= 30) {
      amber = true;
      noteDays(d);
      reasons.push({
        level: 'amber',
        code: `enhanced_${level}_soon`,
        article: '8',
        message: `Усиленный режим (${label} этап) заканчивается ${fmt(until)} (через ${d} дн.) — проведите внеплановую проверку в период этапа.`,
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

  // Активный (незакрытый) этап усиленного режима не даёт «зелёный»
  // даже при статусе resolved.
  const activeFutureRegime = regimes.some((stage) => stage.active);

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
      message: 'Нарушения устранены, но действует незакрытый этап усиленного режима.',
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
  const enhanced = getEnhancedStages(record, now);
  const r1 = enhanced.stage1.until;
  const r2 = enhanced.stage2.until;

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
    text: 'Ст. 8: плановые проверки — не чаще 1 раза в 3 года; усиленный режим контроля — I-перевод на 3 месяца со дня внеплановой проверки исполнения предписания, затем II-перевод — ещё на 3 месяца.',
  });
  if (r1) {
    const limitText = enhanced.stage1.limit ? `, предельная дата — ${fmt(enhanced.stage1.limit)}` : '';
    hints.push({
      article: '8',
      level: 'info',
      text: `Ст. 8: I этап усиленного режима — 3 месяца со дня внеплановой проверки исполнения предписания${limitText}; I-перевод до ${fmt(r1)}, внеплановая проверка проводится в период этапа.`,
    });
  }
  if (r2) {
    const limitText = enhanced.stage2.limit ? ` (предельная дата — ${fmt(enhanced.stage2.limit)})` : '';
    hints.push({
      article: '8',
      level: 'info',
      text: `Ст. 8: II этап усиленного режима — ещё 3 месяца со дня I-перевода${limitText}; II-перевод до ${fmt(r2)}, внеплановая проверка проводится в период этапа.`,
    });
  }
  for (const issue of validateEnhancedDates(record, now)) {
    if (issue.level === 'info') continue;
    hints.push({
      article: '8',
      level: 'warning',
      text: `Ст. 8: ${issue.message}`,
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
