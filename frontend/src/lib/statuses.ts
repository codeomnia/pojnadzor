/**
 * Единый справочник статусов для реестров «Юр. лица» и «Многоэтажки».
 *
 * Три канонические формулировки совпадают с текстом в выгрузках Excel и
 * значениями в колонках status / status_raw боевой БД. Код статуса
 * (status_code: resolved | in_progress | partially_resolved) вычисляется
 * триггером БД и зеркалится функцией normalizeStatusCode на фронтенде.
 */
import { normalizeStatusCode, type StatusCode } from './deadlines';

export type StatusTone = 'success' | 'info' | 'warning' | 'neutral';

export interface StatusOption {
  code: Exclude<StatusCode, 'unknown'>;
  /** Полная каноническая формулировка — хранится в status / status_raw. */
  value: string;
  /** Короткая подпись для бейджа в таблице. */
  short: string;
  /** Цветовая тональность. */
  tone: StatusTone;
  /** Класс строки таблицы (фон + акцентная полоса). */
  rowClass: string;
}

export const STATUS_OPTIONS: StatusOption[] = [
  {
    code: 'resolved',
    value: 'Нарушения устранены в полном объеме либо не выявлены',
    short: 'Устранено / не выявлено',
    tone: 'success',
    rowClass: 'row-status-resolved',
  },
  {
    code: 'in_progress',
    // Формулировка из выгрузки сохраняет «находиться» — не исправляем,
    // чтобы новые значения совпадали с историческими данными и отчётами.
    value: 'Объект защиты находиться в стадии проверки',
    short: 'На стадии проверки',
    tone: 'info',
    rowClass: 'row-status-progress',
  },
  {
    code: 'partially_resolved',
    value:
      'Выполнены все процессуальные действия но выявленные нарушения устранены не в полном объеме',
    short: 'Устранено не полностью',
    tone: 'warning',
    rowClass: 'row-status-partial',
  },
];

const OPTION_BY_CODE = new Map(STATUS_OPTIONS.map((o) => [o.code, o]));

export function getStatusOption(code: StatusCode | null | undefined): StatusOption | null {
  return code && code !== 'unknown' ? OPTION_BY_CODE.get(code as StatusOption['code']) ?? null : null;
}

/**
 * Код статуса записи. Доверяем status_code, если он конкретный; для старых
 * строк без кода (или с unknown при наличии текста) восстанавливаем код
 * из текста status_raw / status.
 */
export function getRecordStatusCode(row: any): StatusCode {
  const code = row?.status_code as StatusCode | null | undefined;
  if (code && code !== 'unknown') return code;
  const text = (row?.status_raw ?? row?.status ?? null) as string | null;
  return normalizeStatusCode(null, text);
}

/** Класс окраски строки для DataTable (или '' для нейтральных строк). */
export function getRowStatusClass(row: any): string {
  const option = getStatusOption(getRecordStatusCode(row));
  return option ? option.rowClass : '';
}

/** Исходный текст статуса записи (для тултипов и селектов). */
export function getRecordStatusText(row: any): string {
  return String(row?.status_raw ?? row?.status ?? '').trim();
}
