import type { ReactNode } from 'react';
import { formatIsoDateValue } from '@/lib/format';

export interface DetailField {
  label: string;
  value?: ReactNode | null;
  /** Поле занимает всю ширину сетки (для длинных текстов). */
  full?: boolean;
  /** Тон текста значения. */
  tone?: 'default' | 'danger' | 'warning' | 'success';
}

const TONE_CLASS: Record<NonNullable<DetailField['tone']>, string> = {
  default: 'text-ink-800 dark:text-ink-200',
  danger: 'text-red-700 dark:text-red-300',
  warning: 'text-amber-800 dark:text-amber-300',
  success: 'text-emerald-700 dark:text-emerald-300',
};

function hasValue(v: ReactNode | null | undefined): boolean {
  if (v === null || v === undefined) return false;
  if (typeof v === 'string' || typeof v === 'number') return String(v).trim() !== '';
  return true;
}

/** Есть ли в записи хотя бы одно непустое поле для раскрывающейся строки. */
export function hasDetailFields(fields: DetailField[]): boolean {
  return fields.some((f) => hasValue(f.value));
}

function formatDetailValue(v: ReactNode | null | undefined): ReactNode | null | undefined {
  if (typeof v === 'string') return formatIsoDateValue(v) ?? v;
  return v;
}

/**
 * Сетка подписанных полей для раскрывающейся строки реестра.
 * Пустые поля скрываются, длинные тексты сохраняют переносы строк Excel.
 */
export function RowDetail({ fields }: { fields: DetailField[] }) {
  const visible = fields
    .map((f) => ({ ...f, value: formatDetailValue(f.value) }))
    .filter((f) => hasValue(f.value));
  if (visible.length === 0) {
    return (
      <p className="text-[12px] font-medium text-ink-400 dark:text-ink-500">
        Дополнительных данных по записи нет.
      </p>
    );
  }
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
      {visible.map((f) => (
        <div key={f.label} className={f.full ? 'sm:col-span-2 lg:col-span-3' : ''}>
          <dt className="text-[10px] font-bold uppercase tracking-wider text-ink-400 dark:text-ink-500">
            {f.label}
          </dt>
          <dd
            className={`mt-0.5 whitespace-pre-line break-words text-[12.5px] leading-relaxed ${
              TONE_CLASS[f.tone ?? 'default']
            }`}
          >
            {f.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Удобный рендер текстового поля: пустая строка -> null (её скроет RowDetail). */
export function textOrNull(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s === '' || s === '-' ? null : s;
}
