import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

export type ToastTone = 'success' | 'error';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

type Listener = (item: ToastItem) => void;
const listeners = new Set<Listener>();
let nextId = 1;

/** Показать всплывающее уведомление (снизу экрана, 3 секунды). */
export function showToast(message: string, tone: ToastTone = 'success') {
  const item: ToastItem = { id: nextId++, message, tone };
  listeners.forEach((l) => l(item));
}

/** Контейнер уведомлений; монтируется один раз в layout. */
export function Toaster() {
  const [items, setItems] = useState<ToastItem[]>([]);

  useEffect(() => {
    const listener: Listener = (item) => {
      setItems((prev) => [...prev.slice(-2), item]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== item.id));
      }, toneDuration(item.tone));
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  if (items.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 lg:bottom-6"
      role="status"
      aria-live="polite"
    >
      {items.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex max-w-md items-center gap-2 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold shadow-lift ${
            t.tone === 'error'
              ? 'bg-red-600 text-white'
              : 'bg-ink-900 text-white dark:bg-white dark:text-ink-900'
          }`}
        >
          {t.tone === 'error' ? (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 dark:text-emerald-600" />
          )}
          {t.message}
        </div>
      ))}
    </div>
  );
}

function toneDuration(tone: ToastTone) {
  return tone === 'error' ? 4500 : 2200;
}
