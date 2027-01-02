import { useState } from 'react';
import { STATUS_OPTIONS } from '@/lib/statuses';

interface StatusSelectProps {
  /** Имя поля формы: "status" (юрлица) или "status_raw" (многоэтажки). */
  name?: string;
  /** Начальное значение (для неконтролируемого использования). */
  defaultValue?: string | null;
  /** Контролируемое значение (если нужно реагировать на выбор снаружи). */
  value?: string | null;
  /** Колбэк об изменении (для контролируемого режима). */
  onValueChange?: (value: string) => void;
  className?: string;
}

/**
 * Единый выпадающий список из трёх канонических статусов.
 * Если в записи сохранена историческая формулировка, не совпадающая
 * с каноном, она добавляется отдельным пунктом и не теряется при сохранении.
 */
export function StatusSelect({
  name = 'status',
  defaultValue = '',
  value,
  onValueChange,
  className = 'input-field',
}: StatusSelectProps) {
  const [inner, setInner] = useState<string>(defaultValue ?? '');
  const controlled = value !== undefined;
  const current = (controlled ? value : inner) ?? '';
  const trimmed = String(current).trim();
  const isCanonical = STATUS_OPTIONS.some((o) => o.value === trimmed);

  return (
    <select
      name={name}
      value={trimmed}
      className={className}
      onChange={(e) => {
        const next = e.target.value;
        if (!controlled) setInner(next);
        onValueChange?.(next);
      }}
    >
      <option value="">— статус не выбран —</option>
      {STATUS_OPTIONS.map((o) => (
        <option key={o.code} value={o.value}>
          {o.value}
        </option>
      ))}
      {trimmed && !isCanonical && <option value={trimmed}>{trimmed} (текущее значение)</option>}
    </select>
  );
}

export default StatusSelect;
