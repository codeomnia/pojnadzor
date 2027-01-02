import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Landmark,
  ShieldAlert,
  AlertTriangle,
  Plus,
  X,
  ChevronDown,
  Sun,
  Moon,
  LogOut,
  BarChart3,
  ShieldCheck,
  Mail,
  Layers,
  MoreHorizontal,
  Flame,
  ClipboardCheck,
  ArrowUpRight,
  Search,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import {
  DEPARTMENTS,
  ROLE_LABELS,
  canEditData,
  canSeeAllDepartments,
  canViewManagerDashboard,
  getRoleLabel,
  getVisibleDepartments,
  type Department,
  type UserRole,
} from '@/types';
import { Logo } from '@/components/Logo';

const PRIMARY_NAV = [
  { name: 'Дашборд', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Юр. лица', href: '/juridical-persons', icon: Building2 },
  { name: 'Многоэтажки', href: '/apartment-buildings', icon: Landmark },
  { name: 'Пожары', href: '/fires', icon: ShieldAlert },
  { name: 'Возгорания', href: '/ignitions', icon: AlertTriangle },
];

const REGISTRY_LINKS = [
  { name: 'Юр. лица и ИП', desc: 'Реестр организаций и проверок', href: '/juridical-persons', icon: Building2, tone: 'from-blue-500 to-indigo-500' },
  { name: 'Многоэтажки', desc: 'Многоквартирные дома и нарушения', href: '/apartment-buildings', icon: Landmark, tone: 'from-sky-500 to-cyan-500' },
  { name: 'Пожары', desc: 'Картотека пожаров и ущерба', href: '/fires', icon: ShieldAlert, tone: 'from-rose-500 to-red-600' },
  { name: 'Возгорания', desc: 'Картотека возгораний', href: '/ignitions', icon: AlertTriangle, tone: 'from-amber-500 to-orange-500' },
  { name: 'Статистика пожаров', desc: 'Своды по годам, причинам, объектам', href: '/fire-stats', icon: BarChart3, tone: 'from-violet-500 to-fuchsia-600' },
];

const MANAGER_LINKS = [
  {
    name: 'Обзор руководителя',
    href: '/manager-dashboard',
    icon: BarChart3,
    roles: ['head', 'admin', 'department_head'] as UserRole[],
  },
  {
    name: 'Пользователи и роли',
    href: '/user-management',
    icon: ShieldCheck,
    roles: ['head', 'admin'] as UserRole[],
  },
  {
    name: 'Telegram-уведомления',
    href: '/telegram-settings',
    icon: Mail,
    roles: ['head', 'admin'] as UserRole[],
  },
];

function getManagementLinks(role?: string | null) {
  return MANAGER_LINKS.filter((item) => item.roles.includes(role as UserRole)).map((item) => ({
    ...item,
    name:
      item.href === '/manager-dashboard' && role === 'department_head'
        ? 'Обзор подразделения'
        : item.name,
  }));
}

const ADD_LINKS = [
  { name: 'Юр. лицо / проверка', href: '/juridical-persons/new', icon: Building2, tone: 'from-blue-500 to-indigo-500' },
  { name: 'Многоэтажка', href: '/apartment-buildings/new', icon: Landmark, tone: 'from-sky-500 to-cyan-500' },
  { name: 'Пожар', href: '/fires/new', icon: Flame, tone: 'from-rose-500 to-red-600' },
  { name: 'Возгорание', href: '/ignitions/new', icon: AlertTriangle, tone: 'from-amber-500 to-orange-500' },
];

function useClickOutside(onOutside: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function handler(e: MouseEvent | TouchEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onOutside();
    }
    document.addEventListener('mousedown', handler);
    document.addEventListener('touchstart', handler);
    return () => {
      document.removeEventListener('mousedown', handler);
      document.removeEventListener('touchstart', handler);
    };
  }, [onOutside]);
  return ref;
}

function roleLabel(role?: string | null) {
  return getRoleLabel(role);
}

function initials(name?: string | null, email?: string | null) {
  const src = (name || email || 'П').trim();
  return src.slice(0, 1).toUpperCase();
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
      title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
      className={`relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-ink-200/80 dark:border-ink-700/80 bg-white/70 dark:bg-ink-900/70 text-ink-600 dark:text-ink-300 hover:text-brand-600 dark:hover:text-amber-300 hover:border-brand-200 dark:hover:border-amber-400/40 hover:shadow-soft transition-all duration-300 active:scale-95 ${className}`}
    >
      <Sun
        className={`absolute h-[18px] w-[18px] transition-all duration-500 ${
          theme === 'dark' ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'
        }`}
      />
      <Moon
        className={`absolute h-[18px] w-[18px] transition-all duration-500 ${
          theme === 'dark' ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'
        }`}
      />
    </button>
  );
}

function SlidingNav() {
  const location = useLocation();
  const containerRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  const isActive = (href: string) =>
    location.pathname === href || location.pathname.startsWith(href + '/');

  useEffect(() => {
    const update = () => {
      const active = PRIMARY_NAV.find((i) => isActive(i.href));
      const el = active ? linkRefs.current[active.href] : null;
      if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth, ready: true });
      else setPill((p) => ({ ...p, ready: false }));
    };
    update();
    const t = window.setTimeout(update, 60);
    window.addEventListener('resize', update);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('resize', update);
    };
  }, [location.pathname]);

  return (
    <div
      ref={containerRef}
      className="relative hidden items-center gap-0.5 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white/60 dark:bg-ink-900/50 p-1 lg:flex"
    >
      <span
        className="pointer-events-none absolute top-1 bottom-1 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 shadow-[0_6px_16px_-6px_rgba(225,29,72,.65)] transition-all duration-300 ease-[cubic-bezier(.22,1,.36,1)]"
        style={{
          left: pill.left,
          width: pill.width,
          opacity: pill.ready ? 1 : 0,
        }}
      />
      {PRIMARY_NAV.map((item) => {
        const active = isActive(item.href);
        return (
          <Link
            key={item.href}
            to={item.href}
            ref={(el) => {
              linkRefs.current[item.href] = el;
            }}
            className={`relative z-10 whitespace-nowrap rounded-xl px-3 py-1.5 text-[13px] font-semibold transition-colors duration-200 ${
              active
                ? 'text-white'
                : 'text-ink-600 dark:text-ink-300 hover:text-ink-900 dark:hover:text-white'
            }`}
          >
            {item.name}
          </Link>
        );
      })}
    </div>
  );
}

function DropdownPanel({
  open,
  children,
  className = '',
}: {
  open: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`absolute right-0 top-[calc(100%+10px)] origin-top-right rounded-2xl border border-ink-200/80 dark:border-ink-800/80 bg-white/95 dark:bg-ink-900/95 shadow-lift backdrop-blur-xl transition-all duration-200 ${
        open
          ? 'pointer-events-auto translate-y-0 scale-100 opacity-100'
          : 'pointer-events-none -translate-y-1 scale-95 opacity-0'
      } ${className}`}
    >
      {children}
    </div>
  );
}

export function TopNav() {
  const { user, profile, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const menuRef = useClickOutside(() => setMenuOpen(false));
  const addRef = useClickOutside(() => setAddOpen(false));
  const managementLinks = getManagementLinks(profile?.role);
  const canAdd = canEditData(profile?.role as UserRole | undefined);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-40 border-b glass supports-[backdrop-filter]:bg-white/70 dark:supports-[backdrop-filter]:bg-ink-950/70">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center gap-3 px-4 sm:h-16 sm:px-6 lg:px-8">
        <Link to="/dashboard" className="shrink-0 transition-transform duration-200 hover:scale-[1.02] active:scale-[0.98]">
          <span className="xl:hidden">
            <Logo compact />
          </span>
          <span className="hidden xl:inline-flex">
            <Logo />
          </span>
        </Link>

        <div className="ml-2 flex flex-1 justify-center xl:ml-6">
          <SlidingNav />
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <Link
            to="/search"
            title="Поиск по всем реестрам"
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-ink-200/80 dark:border-ink-700/80 bg-white/70 dark:bg-ink-900/70 px-2.5 text-ink-600 dark:text-ink-300 hover:text-brand-600 dark:hover:text-amber-300 hover:shadow-soft transition-all"
          >
            <Search className="h-[18px] w-[18px]" />
            <span className="hidden text-[13px] font-medium lg:inline">Поиск</span>
          </Link>

          {canViewManagerDashboard(profile?.role as UserRole) && (
            <Link
              to="/manager-dashboard"
              title={
                profile?.role === 'department_head'
                  ? 'Обзор подразделения'
                  : 'Обзор руководителя'
              }
              className="hidden h-9 w-9 items-center justify-center rounded-xl border border-ink-200/80 dark:border-ink-700/80 bg-white/70 dark:bg-ink-900/70 text-ink-600 dark:text-ink-300 hover:text-brand-600 dark:hover:text-amber-300 hover:shadow-soft transition-all xl:inline-flex"
            >
              <BarChart3 className="h-[18px] w-[18px]" />
            </Link>
          )}

          <ThemeToggle />

          {canAdd && (
            <div className="relative hidden lg:block" ref={addRef}>
              <button
                type="button"
                onClick={() => setAddOpen((o) => !o)}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 px-3.5 text-[13px] font-semibold text-white shadow-[0_8px_18px_-8px_rgba(225,29,72,.7)] hover:-translate-y-0.5 transition-all"
              >
                <Plus className={`h-4 w-4 transition-transform duration-300 ${addOpen ? 'rotate-45' : ''}`} />
                Добавить
              </button>
              <DropdownPanel open={addOpen} className="w-64 p-2">
                {ADD_LINKS.map((item) => (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={() => setAddOpen(false)}
                    className="flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium text-ink-700 dark:text-ink-200 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors"
                  >
                    <span className={`flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${item.tone} text-white shadow-sm`}>
                      <item.icon className="h-4 w-4" />
                    </span>
                    {item.name}
                  </Link>
                ))}
              </DropdownPanel>
            </div>
          )}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="group flex items-center gap-2 rounded-xl border border-transparent p-0.5 pr-1 hover:border-ink-200/80 dark:hover:border-ink-700/80 hover:bg-white/60 dark:hover:bg-ink-900/60 transition-all"
              aria-label="Меню профиля"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-ink-800 to-ink-950 dark:from-brand-500 dark:to-amber-500 text-sm font-bold text-white shadow-sm">
                {initials(profile?.full_name, user?.email)}
              </span>
              <span className="hidden items-center gap-1 sm:flex">
                <span className="hidden max-w-[110px] truncate text-[13px] font-semibold text-ink-700 dark:text-ink-200 xl:block">
                  {profile?.full_name || user?.email}
                </span>
                <ChevronDown className={`h-4 w-4 text-ink-400 transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} />
              </span>
            </button>

            <DropdownPanel open={menuOpen} className="w-72 p-2">
              <div className="flex items-center gap-3 rounded-xl bg-gradient-to-br from-ink-50 to-white dark:from-ink-800/80 dark:to-ink-900 px-3 py-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-amber-500 text-base font-bold text-white shadow-glow">
                  {initials(profile?.full_name, user?.email)}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-ink-900 dark:text-white">
                    {profile?.full_name || 'Пользователь'}
                  </p>
                  <p className="truncate text-xs text-ink-500 dark:text-ink-400">{user?.email}</p>
                  <span className="mt-1 inline-flex rounded-full bg-brand-50 dark:bg-brand-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-700 dark:text-rose-300">
                    {roleLabel(profile?.role)}
                  </span>
                </div>
              </div>

              {managementLinks.length > 0 && (
                <div className="mt-2 border-t border-ink-100 dark:border-ink-800 pt-2">
                  <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-ink-400">Управление</p>
                  {managementLinks.map((item) => (
                    <Link
                      key={item.href}
                      to={item.href}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-ink-700 dark:text-ink-200 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors"
                    >
                      <item.icon className="h-4 w-4 text-ink-400" />
                      {item.name}
                    </Link>
                  ))}
                </div>
              )}

              <div className="mt-2 border-t border-ink-100 dark:border-ink-800 pt-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-[13px] font-medium text-ink-700 dark:text-ink-200 hover:bg-ink-50 dark:hover:bg-ink-800 transition-colors"
                >
                  <span className="flex items-center gap-2.5">
                    {theme === 'dark' ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4 text-ink-400" />}
                    {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
                  </span>
                  <span className={`relative h-5 w-9 rounded-full transition-colors ${theme === 'dark' ? 'bg-brand-500' : 'bg-ink-200'}`}>
                    <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${theme === 'dark' ? 'left-[18px]' : 'left-0.5'}`} />
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium text-brand-600 dark:text-rose-400 hover:bg-brand-50 dark:hover:bg-brand-500/10 transition-colors"
                >
                  <LogOut className="h-4 w-4" />
                  Выйти из аккаунта
                </button>
              </div>
            </DropdownPanel>
          </div>
        </div>
      </div>
    </header>
  );
}

function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] lg:hidden">
      <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm animate-fade-in" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-[28px] border-t border-ink-200/70 dark:border-ink-800/70 bg-white dark:bg-ink-900 px-5 pb-8 pt-3 shadow-2xl animate-slide-up safe-bottom">
        <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-ink-200 dark:bg-ink-700" />
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-display text-lg font-extrabold tracking-tight text-ink-900 dark:text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-ink-100 dark:bg-ink-800 text-ink-500 dark:text-ink-300"
            aria-label="Закрыть"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function BottomNav() {
  const { profile, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState<'registries' | 'add' | 'more' | null>(null);
  const managementLinks = getManagementLinks(profile?.role);
  const canAdd = canEditData(profile?.role as UserRole | undefined);

  const isActive = (href: string) =>
    location.pathname === href || location.pathname.startsWith(href + '/');

  const close = () => setSheet(null);

  const handleLogout = async () => {
    close();
    await logout();
    navigate('/login');
  };

  return (
    <>
      <nav className="fixed inset-x-0 bottom-0 z-50 lg:hidden">
        <div className="safe-bottom border-t border-ink-200/70 dark:border-ink-800/70 bg-white/90 dark:bg-ink-950/90 backdrop-blur-xl shadow-[0_-8px_30px_-12px_rgba(15,23,42,.25)]">
          <div className="mx-auto grid h-[62px] max-w-md grid-cols-5 items-center px-2">
            <Link
              to="/dashboard"
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
                isActive('/dashboard') ? 'text-brand-600 dark:text-rose-400' : 'text-ink-400 dark:text-ink-500'
              }`}
            >
              <LayoutDashboard className="h-[21px] w-[21px]" />
              Главная
            </Link>
            <button
              type="button"
              onClick={() => setSheet('registries')}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
                ['/juridical-persons', '/apartment-buildings', '/fires', '/ignitions'].some(isActive)
                  ? 'text-brand-600 dark:text-rose-400'
                  : 'text-ink-400 dark:text-ink-500'
              }`}
            >
              <Layers className="h-[21px] w-[21px]" />
              Реестры
            </button>
            <div className="flex justify-center">
              {canAdd && (
                <button
                  type="button"
                  onClick={() => setSheet('add')}
                  aria-label="Добавить запись"
                  className="-mt-7 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 via-brand-600 to-amber-500 text-white shadow-[0_10px_25px_-6px_rgba(225,29,72,.7)] ring-4 ring-[#f4f5fa] dark:ring-ink-950 active:scale-95 transition-transform"
                >
                  <Plus className="h-7 w-7" />
                </button>
              )}
            </div>
            <Link
              to="/juridical-persons"
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
                isActive('/juridical-persons') ? 'text-brand-600 dark:text-rose-400' : 'text-ink-400 dark:text-ink-500'
              }`}
            >
              <ClipboardCheck className="h-[21px] w-[21px]" />
              Проверки
            </Link>
            <button
              type="button"
              onClick={() => setSheet('more')}
              className={`flex flex-col items-center gap-0.5 rounded-xl py-1.5 text-[10px] font-semibold transition-colors ${
                ['/manager-dashboard', '/user-management', '/telegram-settings'].some(isActive)
                  ? 'text-brand-600 dark:text-rose-400'
                  : 'text-ink-400 dark:text-ink-500'
              }`}
            >
              <MoreHorizontal className="h-[21px] w-[21px]" />
              Ещё
            </button>
          </div>
        </div>
      </nav>

      <Sheet open={sheet === 'registries'} onClose={close} title="Реестры">
        <div className="space-y-2">
          {REGISTRY_LINKS.map((item) => (
            <Link
              key={item.href}
              to={item.href}
              onClick={close}
              className="flex items-center gap-3 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white dark:bg-ink-900/60 p-3 active:scale-[0.99] transition-transform"
            >
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${item.tone} text-white shadow-md`}>
                <item.icon className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-ink-900 dark:text-white">{item.name}</span>
                <span className="block truncate text-xs text-ink-500 dark:text-ink-400">{item.desc}</span>
              </span>
              <ArrowUpRight className="h-4 w-4 text-ink-400" />
            </Link>
          ))}
        </div>
      </Sheet>

      <Sheet open={canAdd && sheet === 'add'} onClose={close} title="Что добавить?">
        <div className="grid grid-cols-2 gap-3">
          {ADD_LINKS.map((item) => (
            <Link
              key={item.href}
              to={item.href}
              onClick={close}
              className="flex flex-col gap-3 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white dark:bg-ink-900/60 p-4 active:scale-[0.98] transition-transform"
            >
              <span className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${item.tone} text-white shadow-md`}>
                <item.icon className="h-5 w-5" />
              </span>
              <span className="text-sm font-semibold text-ink-900 dark:text-white">{item.name}</span>
            </Link>
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet === 'more'} onClose={close} title="Профиль и настройки">
        <div className="mb-4 flex items-center gap-3 rounded-2xl bg-gradient-to-br from-brand-50 to-amber-50 dark:from-ink-800 dark:to-ink-900 p-3.5">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-amber-500 text-lg font-bold text-white shadow-glow">
            {initials(profile?.full_name, profile?.email)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink-900 dark:text-white">{profile?.full_name || 'Пользователь'}</p>
            <p className="truncate text-xs text-ink-500 dark:text-ink-400">{profile?.email}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-brand-600 dark:text-rose-300">{roleLabel(profile?.role)}</p>
          </div>
        </div>

        {managementLinks.length > 0 && (
          <div className="mb-4 space-y-1.5">
            {managementLinks.map((item) => (
              <Link
                key={item.href}
                to={item.href}
                onClick={close}
                className="flex items-center gap-3 rounded-xl border border-ink-200/70 dark:border-ink-800/70 bg-white dark:bg-ink-900/60 px-3.5 py-3 text-sm font-medium text-ink-800 dark:text-ink-100 active:bg-ink-50 dark:active:bg-ink-800"
              >
                <item.icon className="h-[18px] w-[18px] text-brand-500" />
                {item.name}
              </Link>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          className="mb-2 flex w-full items-center justify-between rounded-xl border border-ink-200/70 dark:border-ink-800/70 bg-white dark:bg-ink-900/60 px-3.5 py-3 text-sm font-medium text-ink-800 dark:text-ink-100"
        >
          <span className="flex items-center gap-3">
            {theme === 'dark' ? <Sun className="h-[18px] w-[18px] text-amber-400" /> : <Moon className="h-[18px] w-[18px] text-brand-500" />}
            {theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          </span>
          <span className={`relative h-5 w-9 rounded-full transition-colors ${theme === 'dark' ? 'bg-brand-500' : 'bg-ink-200'}`}>
            <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${theme === 'dark' ? 'left-[18px]' : 'left-0.5'}`} />
          </span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-brand-50 dark:bg-brand-500/10 px-3.5 py-3 text-sm font-semibold text-brand-700 dark:text-rose-300"
        >
          <LogOut className="h-4 w-4" />
          Выйти из аккаунта
        </button>
      </Sheet>
    </>
  );
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  color = 'blue',
  to,
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ElementType;
  color?: 'blue' | 'red' | 'green' | 'yellow' | 'gray';
  /** Если задано — карточка становится ссылкой на раздел/отфильтрованный реестр. */
  to?: string;
}) {
  const toneMap: Record<string, string> = {
    blue: 'from-blue-500 to-indigo-500 shadow-blue-500/30',
    red: 'from-rose-500 to-red-600 shadow-rose-500/30',
    green: 'from-emerald-500 to-teal-500 shadow-emerald-500/30',
    yellow: 'from-amber-400 to-orange-500 shadow-amber-500/30',
    gray: 'from-slate-500 to-slate-700 shadow-slate-500/30',
  };
  const glowMap: Record<string, string> = {
    blue: 'bg-blue-500',
    red: 'bg-rose-500',
    green: 'bg-emerald-500',
    yellow: 'bg-amber-500',
    gray: 'bg-slate-500',
  };
  const display = typeof value === 'number' ? value.toLocaleString('ru-RU') : value;
  const baseClass =
    'group relative overflow-hidden rounded-2xl border border-ink-200/80 dark:border-ink-800/80 bg-white/90 dark:bg-ink-900/70 p-4 sm:p-5 shadow-soft backdrop-blur-xl transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift';
  const inner = (
    <>
      <div className={`pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full ${glowMap[color]} opacity-[0.12] blur-2xl transition-opacity duration-300 group-hover:opacity-25`} />
      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-500 dark:text-ink-400">{title}</p>
          <p className="mt-1.5 break-words font-display text-2xl font-extrabold tracking-tight text-ink-900 dark:text-white sm:text-[28px]">
            {display}
          </p>
          {subtitle && <p className="mt-1 text-[11px] text-ink-400 dark:text-ink-500">{subtitle}</p>}
        </div>
        {Icon && (
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg ${toneMap[color]} transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3`}>
            <Icon className="h-5 w-5" />
          </div>
        )}
      </div>
    </>
  );
  if (to) {
    return (
      <Link
        to={to}
        className={`${baseClass} hover:border-brand-200 dark:hover:border-brand-500/40`}
      >
        {inner}
      </Link>
    );
  }
  return <div className={baseClass}>{inner}</div>;
}

export function DepartmentFilter({
  value,
  onChange,
}: {
  value: Department | 'Все';
  onChange: (v: Department | 'Все') => void;
}) {
  const { profile } = useAuth();
  const role = profile?.role as UserRole | undefined;
  const showAll = !role || canSeeAllDepartments(role);
  const visible = showAll ? DEPARTMENTS : getVisibleDepartments(role, profile?.department);
  const single = !showAll && visible.length === 1;

  return (
    <div className="relative w-full max-w-xs sm:w-60">
      <select
        value={value}
        onChange={(e) => onChange((e.target.value as Department | 'Все') ?? 'Все')}
        disabled={single}
        className="input-field appearance-none pr-9 font-medium disabled:cursor-default disabled:opacity-100"
      >
        {showAll ? (
          <>
            <option value="Все">Все подразделения</option>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </>
        ) : single ? (
          <option value="Все">{visible[0]}</option>
        ) : visible.length > 1 ? (
          <>
            <option value="Все">Все мои подразделения</option>
            {visible.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </>
        ) : (
          <option value="Все">Подразделение не назначено</option>
        )}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { cls: string; label?: string }> = {
    active: { cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30' },
    overdue: { cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30' },
    warning: { cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30' },
    completed: { cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:border-blue-500/30' },
    suspended: { cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-500/30' },
    inspector: { cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-500/10 dark:text-sky-300 dark:border-sky-500/30' },
    department_head: { cls: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:border-teal-500/30' },
    head: { cls: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-500/10 dark:text-violet-300 dark:border-violet-500/30' },
    admin: { cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30' },
    viewer: { cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-500/30' },
  };
  const labels: Record<string, string> = {
    inspector: ROLE_LABELS.inspector,
    department_head: ROLE_LABELS.department_head,
    head: ROLE_LABELS.head,
    admin: ROLE_LABELS.admin,
    viewer: ROLE_LABELS.viewer,
  };
  const v = map[status] ?? { cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700' };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${v.cls}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {labels[status] ?? status}
    </span>
  );
}

export function ActDeadlineBadge({ status }: { status: 'on_time' | 'warning' | 'overdue' }) {
  const variants: Record<string, string> = {
    on_time: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:border-emerald-500/30',
    warning: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:border-amber-500/30',
    overdue: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:border-rose-500/30',
  };
  const labels: Record<string, string> = {
    on_time: 'В срок',
    warning: 'Контроль',
    overdue: 'Просрочено',
  };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${variants[status]}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {labels[status]}
    </span>
  );
}
