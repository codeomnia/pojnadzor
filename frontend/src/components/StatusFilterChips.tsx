import { STATUS_OPTIONS, STATUS_CHIP_ACTIVE_CLASS, type StatusCode } from '@/lib/statuses';

export type StatusFilterValue = 'all' | StatusCode;

export type StatusCounts = Record<StatusCode | 'all', number>;

interface StatusFilterChipsProps {
  value: StatusFilterValue;
  onChange: (value: StatusFilterValue) => void;
  counts: StatusCounts;
}

const DOT: Record<StatusCode, string> = {
  resolved: 'bg-emerald-500',
  in_progress: 'bg-sky-500',
  partially_resolved: 'bg-amber-500',
  unknown: 'bg-ink-300 dark:bg-ink-600',
};

/**
 * Горизонтальная панель чипов-фильтров статуса со счётчиками:
 * Все · Устранено · На проверке · Не полностью · Без статуса.
 */
export function StatusFilterChips({ value, onChange, counts }: StatusFilterChipsProps) {
  const items: { key: StatusFilterValue; label: string; count: number; dot?: StatusCode }[] = [
    { key: 'all', label: 'Все', count: counts.all },
    ...STATUS_OPTIONS.map((o) => ({
      key: o.code as StatusFilterValue,
      label: o.short,
      count: counts[o.code] ?? 0,
      dot: o.code,
    })),
    { key: 'unknown', label: 'Без статуса', count: counts.unknown ?? 0, dot: 'unknown' as StatusCode },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-0.5 text-[11px] font-bold uppercase tracking-wider text-ink-400">
        Статус
      </span>
      {items.map((item) => {
        const active = value === item.key;
        const activeClass =
          item.key === 'all'
            ? 'border-ink-900 bg-ink-900 text-white dark:border-white dark:bg-white dark:text-ink-900'
            : STATUS_CHIP_ACTIVE_CLASS[item.key as StatusCode];
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange(item.key)}
            aria-pressed={active}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition-all duration-150 active:scale-[0.97] ${
              active
                ? `${activeClass} shadow-sm`
                : 'border-ink-200 bg-white text-ink-600 hover:-translate-y-px hover:border-ink-300 hover:shadow-sm dark:border-ink-700 dark:bg-ink-900/70 dark:text-ink-300 dark:hover:border-ink-600'
            }`}
          >
            {item.dot && (
              <span
                className={`h-2 w-2 rounded-full ${DOT[item.dot]} ${active ? 'ring-1 ring-white/50' : ''}`}
              />
            )}
            {item.label}
            <span
              className={`ml-0.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-px text-[10px] font-bold tabular-nums ${
                active
                  ? 'bg-white/25 text-current'
                  : 'bg-ink-100 text-ink-500 dark:bg-ink-800 dark:text-ink-400'
              }`}
            >
              {item.count}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export default StatusFilterChips;
