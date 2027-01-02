/**
 * Единый справочник статусов для реестров «Юр. лица» и «Многоэтажки».
 *
 * Три канонические формулировки совпадают с текстом в выгрузках Excel и
 * значениями в колонках status / status_raw боевой БД. Код статуса
 * (status_code: resolved | in_progress | partially_resolved) вычисляется
 * триггером БД и зеркалится функцией normalizeStatusCode на фронтенде.
 */
import { normalizeStatusCode, type StatusCode } from './deadlines';

export type { StatusCode } from './deadlines';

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

/** Конфигурация сворачиваемых групп реестра (порядок = порядок в таблице). */
export interface StatusGroupConfig {
  key: StatusCode;
  label: string;
  /** Полностью литеральный класс точки-индикатора (сканируется Tailwind). */
  dotClass: string;
}

export const STATUS_GROUPS: StatusGroupConfig[] = [
  { key: 'resolved', label: 'Устранено / не выявлено', dotClass: 'bg-emerald-500' },
  { key: 'in_progress', label: 'На стадии проверки', dotClass: 'bg-sky-500' },
  { key: 'partially_resolved', label: 'Устранено не полностью', dotClass: 'bg-amber-500' },
  { key: 'unknown', label: 'Без статуса / другое', dotClass: 'bg-ink-300 dark:bg-ink-600' },
];

/** Широкий цветной левый бордюр карточки записи (без сдвига раскладки). */
export const STATUS_ACCENT_CLASS: Record<StatusCode, string> = {
  resolved: 'border-l-4 border-l-emerald-500',
  in_progress: 'border-l-4 border-l-sky-500',
  partially_resolved: 'border-l-4 border-l-amber-500',
  unknown: '',
};

/** Активные цвета чипов фильтра (полностью литеральные классы). */
export const STATUS_CHIP_ACTIVE_CLASS: Record<StatusCode, string> = {
  resolved:
    'border-emerald-300 bg-emerald-500 text-white dark:border-emerald-400 dark:bg-emerald-500',
  in_progress: 'border-sky-300 bg-sky-500 text-white dark:border-sky-400 dark:bg-sky-500',
  partially_resolved:
    'border-amber-300 bg-amber-500 text-white dark:border-amber-400 dark:bg-amber-500',
  unknown: 'border-ink-400 bg-ink-500 text-white dark:border-ink-500 dark:bg-ink-600',
};

/** Исходный текст статуса записи (для тултипов и селектов). */
export function getRecordStatusText(row: any): string {
  return String(row?.status_raw ?? row?.status ?? '').trim();
}
