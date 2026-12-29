import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  Building2,
  Landmark,
  ShieldAlert,
  LogOut,
  Menu,
  X,
  User,
  ChevronLeft,
  BarChart3,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { DEPARTMENTS, canSeeAllDepartments } from '@/types';

const NAV_ITEMS = [
  { name: 'Дашборд', href: '/dashboard', icon: LayoutDashboard },
  { name: 'Юр. лица', href: '/juridical-persons', icon: Building2 },
  { name: 'Многоэтажки', href: '/apartment-buildings', icon: Landmark },
  { name: 'Пожары', href: '/fires', icon: ShieldAlert },
  { name: 'Возгорания', href: '/ignitions', icon: ShieldAlert },
  { name: 'Контроль проверок', href: '/inspections', icon: FileText },
];

const MANAGER_NAV_ITEMS = [
  { name: 'Обзор руководителя', href: '/manager-dashboard', icon: BarChart3 },
  { name: 'Пользователи и роли', href: '/user-management', icon: ShieldCheck },
  { name: 'Telegram-уведомления', href: '/telegram-settings', icon: Mail },
];

export function Sidebar() {
  const { logout, profile } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const isManager = canSeeAllDepartments(profile?.role as any);

  const isActive = (href: string) => location.pathname === href;

  const allNavItems = isManager ? [...NAV_ITEMS, ...MANAGER_NAV_ITEMS] : NAV_ITEMS;

  return (
    <>
      {/* Мобильный overlay */}
      {typeof window !== 'undefined' && window.innerWidth < 768 && open && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm"
          onClick={() => setOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Десктопный sidebar (всегда виден) */}
      <aside
        className={`hidden md:flex fixed left-0 top-0 h-full border-r border-gray-200 bg-white w-64 z-50 flex-col`}
      >
        <div className="flex h-16 items-center justify-between border-b border-gray-200 px-4">
          <span className="text-sm font-semibold text-gray-900">ПожНадзор</span>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-1">
          {allNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                to={item.href}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive(item.href)
                    ? 'bg-red-50 text-red-600'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.name}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gray-200 p-4">
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
          >
            <LogOut className="h-5 w-5" />
            Выйти
          </button>
        </div>
      </aside>

      {/* Мобильный sidebar (drawer) */}
      <aside
        className={`fixed left-0 top-0 h-full border-r border-gray-200 bg-white w-72 z-50 flex-col transform transition-transform duration-300 ${
          open ? 'translate-x-0' : '-translate-x-full'
        } md:hidden`}
      >
        <div className="flex h-16 items-center justify-between border-b border-gray-200 px-4">
          <span className="text-sm font-semibold text-gray-900">ПожНадзор</span>
          <button
            onClick={() => setOpen(false)}
            className="rounded-md p-2 text-gray-400 hover:text-gray-900"
            aria-label="Закрыть меню"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-4 space-y-1">
          {allNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                to={item.href}
                onClick={() => setOpen(false)}
                className={`flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                  isActive(item.href)
                    ? 'bg-red-50 text-red-600'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                <Icon className="h-5 w-5" />
                {item.name}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-gray-200 p-4">
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
          >
            <LogOut className="h-5 w-5" />
            Выйти
          </button>
        </div>
      </aside>
    </>
  );
}

export function Navbar({ user }: { user: { email: string | null } }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { profile } = useAuth();

  return (
    <header className="sticky top-0 z-40 border-b border-gray-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSidebarOpen((o) => !o)}
            className="md:hidden p-2 text-gray-600 hover:text-gray-900"
            aria-label="Меню"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="font-semibold text-gray-900 hidden sm:inline">ПожНадзор</span>
          <span className="text-xs font-medium text-red-600 bg-red-50 px-2 py-0.5 rounded hidden sm:inline">
            ред. от 11.07.2026
          </span>
        </div>
        <div className="flex items-center gap-3">
          {user.email ? (
            <div className="hidden md:flex items-center gap-1 text-xs text-gray-500">
              <User className="h-4 w-4" />
              <span>{user.email}</span>
            </div>
          ) : (
            <Link
              to="/login"
              className="text-xs font-medium text-red-600 hover:text-red-700 border border-red-200 bg-red-50 px-3 py-1.5 rounded-md"
            >
              Войти
            </Link>
          )}
          {profile && profile.role && (
            <span className="text-xs bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
              {profile.role === 'head' ? 'Руководитель' : profile.role === 'admin' ? 'Админ' : 'Инспектор'}
            </span>
          )}
        </div>
      </div>
    </header>
  );
}

export function DepartmentFilter({
  value,
  onChange,
}: {
  value: Department | 'Все';
  onChange: (v: Department | 'Все') => void;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange((e.target.value as Department | 'Все') ?? 'Все')}
      className="input-field w-full max-w-xs sm:max-w-sm"
    >
      <option value="Все">Все подразделения</option>
      {DEPARTMENTS.map((d) => (
        <option key={d} value={d}>
          {d}
        </option>
      ))}
    </select>
  );
}

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  color = 'blue',
}: {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ElementType;
  color?: 'blue' | 'red' | 'green' | 'yellow' | 'gray';
}) {
  const colorMap: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600 border-blue-200',
    red: 'bg-red-50 text-red-600 border-red-200',
    green: 'bg-green-50 text-green-600 border-green-200',
    yellow: 'bg-yellow-50 text-yellow-600 border-yellow-200',
    gray: 'bg-gray-50 text-gray-600 border-gray-200',
  };
  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-gray-500">{title}</p>
          <p className="text-2xl font-bold text-gray-900">{value}</p>
          {subtitle && <p className="text-xs text-gray-400">{subtitle}</p>}
        </div>
        <div className={`w-8 h-8 rounded flex items-center justify-center ${colorMap[color]}`}>
          {Icon ? <Icon className="h-5 w-5" /> : null}
        </div>
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const variants: Record<string, string> = {
    active: 'bg-green-100 text-green-700 border-green-200',
    overdue: 'bg-red-100 text-red-700 border-red-200',
    warning: 'bg-yellow-100 text-yellow-700 border-yellow-200',
    completed: 'bg-blue-100 text-blue-700 border-blue-200',
    suspended: 'bg-gray-100 text-gray-700 border-gray-200',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${variants[status] ?? 'bg-gray-100 text-gray-600'}`}>
      {status}
    </span>
  );
}

export function ActDeadlineBadge({ status }: { status: 'on_time' | 'warning' | 'overdue' }) {
  const variants: Record<string, string> = {
    on_time: 'bg-green-100 text-green-700 border-green-200',
    warning: 'bg-yellow-100 text-yellow-700 border-yellow-200',
    overdue: 'bg-red-100 text-red-700 border-red-200',
  };
  const labels: Record<string, string> = {
    on_time: 'В срок',
    warning: 'Контроль',
    overdue: 'Просрочено',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${variants[status]}`}>
      {labels[status]}
    </span>
  );
}

