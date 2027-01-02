import {
  getRecordStatusCode,
  getRecordStatusText,
  getStatusOption,
  type StatusTone,
} from '@/lib/statuses';

const BADGE_CLASS: Record<StatusTone, string> = {
  success:
    'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300',
  info: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300',
  warning:
    'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300',
  neutral:
    'border-ink-200 bg-ink-50 text-ink-500 dark:border-ink-700 dark:bg-ink-800/60 dark:text-ink-400',
};

const DOT_CLASS: Record<StatusTone, string> = {
  success: 'bg-emerald-500',
  info: 'bg-sky-500',
  warning: 'bg-amber-500',
  neutral: 'bg-ink-400',
};

/**
 * Компактный бейдж статуса для ячеек таблицы. Показывает короткую подпись,
 * полную каноническую формулировку — во всплывающей подсказке (title).
 * Для неизвестных исторических формулировок показывает исходный текст.
 */
export function StatusBadge({ row }: { row: any }) {
  const code = getRecordStatusCode(row);
  const option = getStatusOption(code);
  const raw = getRecordStatusText(row);

  if (option) {
    return (
      <span
        title={option.value}
        className={`inline-flex w-fit max-w-full items-start gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-snug ${BADGE_CLASS[option.tone]}`}
      >
        <span className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[option.tone]}`} />
        <span className="break-words">{option.short}</span>
      </span>
    );
  }

  if (raw) {
    // Исторический/нестандартный текст — сохраняем его видимым.
    return (
      <span
        title={raw}
        className={`inline-flex w-fit max-w-full items-start gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-snug ${BADGE_CLASS.neutral}`}
      >
        <span className={`mt-[5px] h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS.neutral}`} />
        <span className="break-words">{raw}</span>
      </span>
    );
  }

  return <span className="text-ink-300 dark:text-ink-600">—</span>;
}

export default StatusBadge;
