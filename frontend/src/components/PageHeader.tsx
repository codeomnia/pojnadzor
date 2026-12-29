import React from 'react';

export function PageHeader({
  title,
  subtitle,
  icon: Icon,
  tone = 'from-brand-500 to-brand-700',
  children,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ElementType;
  tone?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-3.5">
        {Icon && (
          <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br ${tone} text-white shadow-lg shadow-brand-500/20`}>
            <Icon className="h-6 w-6" />
          </span>
        )}
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-900 dark:text-white sm:text-[28px]">
            {title}
          </h1>
          {subtitle && <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{subtitle}</p>}
        </div>
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export default PageHeader;
