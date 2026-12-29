import { useId } from 'react';

export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 48 48" className={className} role="img" aria-label="ПожНадзор">
      <defs>
        <linearGradient id={`bg-${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="48%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#f97316" />
        </linearGradient>
        <linearGradient id={`fl-${uid}`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0%" stopColor="#be123c" />
          <stop offset="60%" stopColor="#e11d48" />
          <stop offset="100%" stopColor="#fb923c" />
        </linearGradient>
        <linearGradient id={`gl-${uid}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.35" />
          <stop offset="55%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill={`url(#bg-${uid})`} />
      <rect width="48" height="48" rx="14" fill={`url(#gl-${uid})`} />
      <path
        d="M24 8.6l10.6 4v8.7c0 7-4.4 12.3-10.6 14.6-6.2-2.3-10.6-7.6-10.6-14.6v-8.7l10.6-4z"
        fill="#ffffff"
        fillOpacity="0.96"
      />
      <path
        d="M24.4 14.2c2.9 3.6 6.2 6 6.2 10.6 0 3.5-2.8 6.2-6.3 6.2s-6.1-2.7-6.1-6.2c0-2 .7-3.4 1.9-4.9.2 1.4.9 2.3 1.7 2.7-.3-3 .1-5.6 2.6-8.4z"
        fill={`url(#fl-${uid})`}
      />
    </svg>
  );
}

export function Logo({
  compact = false,
  className = '',
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <span className={`inline-flex items-center gap-2.5 select-none ${className}`}>
      <LogoMark className={compact ? 'h-8 w-8' : 'h-9 w-9 drop-shadow-[0_4px_10px_rgba(225,29,72,0.35)]'} />
      <span className="flex flex-col leading-none">
        <span
          className={`font-display font-extrabold tracking-[-0.03em] text-ink-900 dark:text-white ${
            compact ? 'text-[17px]' : 'text-[20px] sm:text-[21px]'
          }`}
        >
          Пож<span className="text-gradient">Надзор</span>
        </span>
        {!compact && (
          <span className="mt-1 hidden text-[9.5px] font-semibold uppercase tracking-[0.18em] text-ink-400 dark:text-ink-500 sm:block">
            ГПН · МВД ПМР
          </span>
        )}
      </span>
    </span>
  );
}

export default Logo;
