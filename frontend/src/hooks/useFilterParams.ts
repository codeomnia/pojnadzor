import { useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DEPARTMENTS,
  getVisibleDepartments,
  type Department,
  type UserRole,
} from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { STATUS_OPTIONS } from '@/lib/statuses';
import type { StatusFilterValue } from '@/components/StatusFilterChips';

const DEPT_STORAGE_KEY = 'pn-dept-filter';

/**
 * Выбранное подразделение — общее для всех страниц (дашборд и реестры).
 * Источник истины: параметр `?dept=` в URL (глубокие ссылки), а при его
 * отсутствии — последний выбор из localStorage. Значение всегда приводится
 * к подразделениям, доступным текущему пользователю по роли.
 */
export function useDepartmentFilter(): [Department | 'Все', (v: Department | 'Все') => void] {
  const [params, setParams] = useSearchParams();
  const { profile } = useAuth();
  const role = profile?.role as UserRole | undefined;

  const allowed: Department[] = useMemo(
    () => (profile ? getVisibleDepartments(role, profile.department) : [...DEPARTMENTS]),
    [profile, role]
  );

  const urlDept = params.get('dept');
  let stored: string | null = null;
  try {
    stored = typeof localStorage !== 'undefined' ? localStorage.getItem(DEPT_STORAGE_KEY) : null;
  } catch {
    stored = null;
  }
  const candidate = (urlDept && allowed.includes(urlDept as Department) ? urlDept : null) ?? stored;
  const value: Department | 'Все' =
    candidate && allowed.includes(candidate as Department) ? (candidate as Department) : 'Все';

  useEffect(() => {
    if (urlDept && allowed.includes(urlDept as Department)) {
      try {
        localStorage.setItem(DEPT_STORAGE_KEY, urlDept);
      } catch {
        /* localStorage недоступен */
      }
    }
  }, [urlDept, allowed]);

  const setValue = useCallback(
    (v: Department | 'Все') => {
      try {
        localStorage.setItem(DEPT_STORAGE_KEY, v);
      } catch {
        /* ignore */
      }
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (v === 'Все') next.delete('dept');
          else next.set('dept', v);
          return next;
        },
        { replace: true }
      );
    },
    [setParams]
  );

  return [value, setValue];
}

/** Булев флаг в URL (`?name=1`) — например, «только просроченные акты». */
export function useFlagParam(name: string): [boolean, (v: boolean) => void] {
  const [params, setParams] = useSearchParams();
  const value = params.get(name) === '1';

  const setValue = useCallback(
    (v: boolean) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (v) next.set(name, '1');
          else next.delete(name);
          return next;
        },
        { replace: true }
      );
    },
    [name, setParams]
  );

  return [value, setValue];
}

const VALID_STATUS: StatusFilterValue[] = [
  'all',
  ...STATUS_OPTIONS.map((o) => o.code),
  'unknown',
];

/**
 * Фильтр статуса в URL (`?status=resolved` и т. п.) — ссылка на
 * отфильтрованный реестр сохраняется и работает при обновлении страницы.
 */
export function useStatusFilterParam(): [
  StatusFilterValue,
  (v: StatusFilterValue) => void,
] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('status');
  const value: StatusFilterValue = VALID_STATUS.includes(raw as StatusFilterValue)
    ? (raw as StatusFilterValue)
    : 'all';

  const setValue = useCallback(
    (v: StatusFilterValue) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (v === 'all') next.delete('status');
          else next.set('status', v);
          return next;
        },
        { replace: true }
      );
    },
    [setParams]
  );

  return [value, setValue];
}
