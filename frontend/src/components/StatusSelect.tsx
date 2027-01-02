import { STATUS_OPTIONS } from '@/lib/statuses';

interface StatusSelectProps {
  /** Имя поля формы: "status" (юрлица) или "status_raw" (многоэтажки). */
  name?: string;
  /** Текущее значение (каноническая или историческая формулировка). */
  defaultValue?: string | null;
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
  className = 'input-field',
}: StatusSelectProps) {
  const current = (defaultValue ?? '').trim();
  const isCanonical = STATUS_OPTIONS.some((o) => o.value === current);

  return (
    <select name={name} defaultValue={current} className={className}>
      <option value="">— статус не выбран —</option>
      {STATUS_OPTIONS.map((o) => (
        <option key={o.code} value={o.value}>
          {o.value}
        </option>
      ))}
      {current && !isCanonical && (
        <option value={current}>{current} (текущее значение)</option>
      )}
    </select>
  );
}

export default StatusSelect;
