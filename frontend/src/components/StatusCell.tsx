import { useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  STATUS_OPTIONS,
  getRecordStatusCode,
  getRecordStatusText,
  getStatusOption,
  type StatusTone,
} from '@/lib/statuses';
import { StatusBadge } from '@/components/StatusBadge';
import { showToast } from '@/components/Toast';

const SELECT_TONE: Record<StatusTone, string> = {
  success:
    'border-emerald-300 bg-emerald-50 text-emerald-800 hover:border-emerald-400 focus:ring-emerald-500/20 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300',
  info: 'border-sky-300 bg-sky-50 text-sky-800 hover:border-sky-400 focus:ring-sky-500/20 dark:border-sky-500/40 dark:bg-sky-500/10 dark:text-sky-300',
  warning:
    'border-amber-300 bg-amber-50 text-amber-900 hover:border-amber-400 focus:ring-amber-500/20 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300',
  neutral:
    'border-ink-200 bg-white text-ink-600 hover:border-ink-300 focus:ring-ink-400/20 dark:border-ink-700 dark:bg-ink-800 dark:text-ink-300',
};

interface StatusCellProps {
  row: any;
  canEdit?: boolean;
  /** Вызывается после выбора нового статуса; страница выполняет UPDATE + optimistic state. */
  onSave: (row: any, value: string) => Promise<void>;
}

/**
 * Ячейка статуса в таблице: для пользователей с правом редактирования —
 * компактный цветной <select> с мгновенным сохранением, для остальных —
 * статичный бейдж. Клики по ячейке не открывают карточку строки.
 */
export function StatusCell({ row, canEdit, onSave }: StatusCellProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  if (!canEdit) return <StatusBadge row={row} />;

  const code = getRecordStatusCode(row);
  const option = getStatusOption(code);
  const raw = getRecordStatusText(row);
  const value = option?.value ?? raw ?? '';
  const tone: StatusTone = option?.tone ?? (raw ? 'neutral' : 'neutral');
  const isCanonical = !!option || !raw;

  return (
    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
      <select
        aria-label="Изменить статус"
        disabled={pending}
        value={value}
        title={error ? 'Не удалось сохранить статус' : 'Изменить статус'}
        onChange={async (e) => {
          const next = e.target.value;
          if (!next || next === value) return;
          setPending(true);
          setError(false);
          try {
            await onSave(row, next);
            showToast('Статус сохранён', 'success');
          } catch {
            setError(true);
            showToast('Не удалось сохранить статус. Попробуйте ещё раз.', 'error');
          } finally {
            setPending(false);
          }
        }}
        className={`w-full min-w-0 cursor-pointer truncate rounded-full border px-2 py-1 text-[11px] font-semibold leading-tight shadow-sm outline-none transition focus:ring-4 disabled:cursor-wait disabled:opacity-60 ${SELECT_TONE[tone]}`}
      >
        {!value && <option value="">— статус —</option>}
        {STATUS_OPTIONS.map((o) => (
          <option key={o.code} value={o.value}>
            {o.short}
          </option>
        ))}
        {raw && !isCanonical && <option value={raw}>{raw}</option>}
      </select>
      {pending && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ink-400" />}
      {error && (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-500" aria-label="Ошибка сохранения" />
      )}
    </div>
  );
}

export default StatusCell;
