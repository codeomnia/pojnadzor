/**
 * Форматирование значений для отображения в реестрах.
 * Даты вида «YYYY-MM-DD» (иногда с временем) показываем как «dd.mm.yyyy»,
 * чтобы все колонки выглядели единообразно и по-русски.
 */
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s][\d:.+-]+Z?)?$/;

export function formatIsoDateValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(ISO_DATE_RE);
  if (!m) return null;
  return `${m[3]}.${m[2]}.${m[1]}`;
}

/** Значение как текст для ячейки/детали/экспорта (даты — dd.mm.yyyy). */
export function formatCellValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const iso = formatIsoDateValue(value);
  if (iso) return iso;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}
