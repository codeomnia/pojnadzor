export type Department =
  | 'ОВПП Днестровск'
  | 'СВПЧ - 1'
  | 'СВПЧ - 2'
  | 'СВПЧ - 3'
  | 'СВПЧ - 6'
  | 'СВПЧ - 7'
  | 'СВПЧ - 8'
  | 'СВПЧ - 9';

export const DEPARTMENTS: Department[] = [
  'ОВПП Днестровск',
  'СВПЧ - 1',
  'СВПЧ - 2',
  'СВПЧ - 3',
  'СВПЧ - 6',
  'СВПЧ - 7',
  'СВПЧ - 8',
  'СВПЧ - 9',
];

export type UserRole = 'inspector' | 'department_head' | 'head' | 'admin' | 'viewer';

export const ROLE_LABELS: Record<UserRole, string> = {
  inspector: 'Инспектор ГПН',
  department_head: 'Начальник отделения ГПН',
  head: 'Руководитель',
  admin: 'Администратор',
  viewer: 'Наблюдатель (только чтение)',
};

export function getRoleLabel(role: string | null | undefined): string {
  return ROLE_LABELS[role as UserRole] ?? 'Инспектор ГПН';
}

/**
 * Дополнительные подразделения, которые видит начальник отделения ГПН,
 * кроме своего собственного.
 */
export const DEPARTMENT_HEAD_EXTRA_DEPARTMENTS: Partial<Record<Department, Department[]>> = {
  'СВПЧ - 8': ['ОВПП Днестровск'],
};

export type InspectionType = 'plan' | 'unscheduled';

export type ActDeadlineStatus = 'on_time' | 'warning' | 'overdue';

export interface UserProfile {
  id: string;
  email?: string | null;
  full_name: string | null;
  department: string | null;
  role: UserRole;
  zone_id: number | null;
  telegram_chat_id: string | null;
}

/**
 * Проверяет, может ли пользователь видеть все подразделения (руководитель или админ)
 */
export function canSeeAllDepartments(role: UserRole | null | undefined): boolean {
  return role === 'head' || role === 'admin' || role === 'viewer';
}

/** Можно ли создавать/редактировать данные (наблюдатель — только чтение). */
export function canEditData(role: UserRole | null | undefined): boolean {
  return role === 'inspector' || role === 'department_head' || role === 'head' || role === 'admin';
}

/**
 * Доступ к странице «Обзор» (всем руководителям, админам и начальникам отделений)
 */
export function canViewManagerDashboard(role: UserRole | null | undefined): boolean {
  return role === 'head' || role === 'admin' || role === 'department_head';
}

/**
 * Подразделения, доступные пользователю:
 *  - head / admin — все подразделения;
 *  - department_head — своё подразделение (+ ОВПП Днестровск для СВПЧ - 8);
 *  - inspector — своё подразделение.
 */
export function getVisibleDepartments(
  role: UserRole | null | undefined,
  department: string | null | undefined
): Department[] {
  if (!role) return [];
  if (canSeeAllDepartments(role)) return DEPARTMENTS;

  const own = DEPARTMENTS.includes(department as Department)
    ? (department as Department)
    : null;
  if (!own) return [];

  if (role === 'department_head') {
    const extra = DEPARTMENT_HEAD_EXTRA_DEPARTMENTS[own] ?? [];
    return [own, ...extra.filter((d) => d !== own)];
  }
  return [own];
}

/**
 * Рабочие дни: пн-пт, без выходных (праздники не учтены)
 */
export function addWorkingDays(date: Date, days: number): Date {
  const result = new Date(date);
  let added = 0;
  while (added < days) {
    result.setDate(result.getDate() + 1);
    const day = result.getDay();
    if (day !== 0 && day !== 6) {
      added += 1;
    }
  }
  return result;
}

export function isOverdue(dateStr: string | null, limitWorkingDays: number): ActDeadlineStatus {
  if (!dateStr) return 'on_time';
  const start = new Date(dateStr);
  const deadline = addWorkingDays(start, limitWorkingDays);
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  deadline.setHours(0, 0, 0, 0);
  if (now > deadline) return 'overdue';
  const diff = (deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
  if (diff <= 2) return 'warning';
  return 'on_time';
}

export function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr: string | null, timeStr: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '—';
  const datePart = d.toLocaleDateString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  return timeStr ? `${datePart} ${timeStr}` : datePart;
}

export function getDepartmentLabel(dept: string | null): string {
  return dept || '—';
}
