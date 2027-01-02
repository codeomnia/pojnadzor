import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { StatCard, DepartmentFilter } from '@/components/layout';
import { LogoMark } from '@/components/Logo';
import { useAuth } from '@/hooks/useAuth';
import { isEnhancedStageActive } from '@/lib/deadlines';
import { fetchAllByDepartment, pgrestInList } from '@/lib/fetchAll';
import { useDepartmentFilter } from '@/hooks/useFilterParams';
import {
  Building2,
  Landmark,
  ShieldAlert,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Plus,
  ArrowUpRight,
  ShieldCheck,
  CalendarDays,
  Flame,
  Sparkles,
  BarChart3,
} from 'lucide-react';
import {
  canEditData,
  canViewManagerDashboard,
  getRoleLabel,
  type UserRole,
} from '@/types';

interface DashboardStats {
  juridical: number;
  apartment: number;
  fires: number;
  ignitions: number;
  overdueActs: number;
  warningActs: number;
  enhancedActive: number;
}

function useCountUp(target: number, duration = 700) {
  const [value, setValue] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const from = prev.current;
    const diff = target - from;
    if (diff === 0) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(from + diff * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
      else prev.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return value;
}

const QUICK_LINKS = [
  { title: 'Юр. лица', desc: 'Организации, ИП и проверки', icon: Building2, href: '/juridical-persons', tone: 'from-blue-500 to-indigo-600', soft: 'bg-blue-500/10 text-blue-600 dark:text-blue-300' },
  { title: 'Многоэтажки', desc: 'Дома, нарушения, предписания', icon: Landmark, href: '/apartment-buildings', tone: 'from-sky-500 to-cyan-500', soft: 'bg-sky-500/10 text-sky-600 dark:text-sky-300' },
  { title: 'Пожары', desc: 'Картотека и материальный ущерб', icon: ShieldAlert, href: '/fires', tone: 'from-rose-500 to-red-600', soft: 'bg-rose-500/10 text-rose-600 dark:text-rose-300' },
  { title: 'Возгорания', desc: 'Картотека возгораний', icon: AlertTriangle, href: '/ignitions', tone: 'from-amber-500 to-orange-500', soft: 'bg-amber-500/10 text-amber-600 dark:text-amber-300' },
  { title: 'Статистика пожаров', desc: 'Своды по годам, причинам, объектам', icon: BarChart3, href: '/fire-stats', tone: 'from-violet-500 to-fuchsia-600', soft: 'bg-violet-500/10 text-violet-600 dark:text-violet-300' },
];

const QUICK_ADD = [
  { label: 'Юр. лицо', href: '/juridical-persons/new', icon: Building2 },
  { label: 'Многоэтажка', href: '/apartment-buildings/new', icon: Landmark },
  { label: 'Пожар', href: '/fires/new', icon: Flame },
  { label: 'Возгорание', href: '/ignitions/new', icon: AlertTriangle },
];

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Доброй ночи';
  if (h < 12) return 'Доброе утро';
  if (h < 18) return 'Добрый день';
  return 'Добрый вечер';
}

export function Dashboard() {
  const { profile } = useAuth();
  const canEdit = canEditData(profile?.role as UserRole | undefined);
  const [stats, setStats] = useState<DashboardStats>({
    juridical: 0,
    apartment: 0,
    fires: 0,
    ignitions: 0,
    overdueActs: 0,
    warningActs: 0,
    enhancedActive: 0,
  });
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useDepartmentFilter();

  useEffect(() => {
    loadStats();
  }, [deptFilter]);

  async function loadStats() {
    setLoading(true);
    try {
      const filter = deptFilter === 'Все' ? '' : deptFilter;
      const today = new Date().toISOString().split('T')[0];
      const warnFrom = new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0];
      const warnTo = new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0];

      const withDept = (query: any) => (filter ? query.eq('department', filter) : query);

      // Точный count без тела ответа (head): estimated врёт из-за устаревшей
      // статистики планировщика после массового импорта (1001 вместо 6031).
      const countEst = { count: 'exact' as const, head: true as const };

      const [jRes, aRes, fRes, iRes, overdueRes, warningRes] = await Promise.all([
        withDept(supabase.from('juridical_persons').select('id', countEst)),
        withDept(supabase.from('apartment_buildings').select('id', countEst)),
        withDept(supabase.from('fires').select('id', countEst)),
        withDept(supabase.from('ignitions').select('id', countEst)),
        // Просроченные акты — по тем же правилам, что и светофор / фильтр ?overdue=1:
        // срок истёк, статус не resolved, внеплановая проверка исполнения не назначена.
        withDept(
          supabase
            .from('juridical_persons')
            .select('id', countEst)
            .lt('prescription_deadline', today)
            .is('unscheduled_prescription_check', null)
            .or('status_code.is.null,status_code.neq.resolved')
        ),
        withDept(
          supabase
            .from('juridical_persons')
            .select('id', countEst)
            .gte('prescription_deadline', warnFrom)
            .lte('prescription_deadline', warnTo)
            .or('status_code.is.null,status_code.neq.resolved')
        ),
      ]);

      // Активный усиленный режим (юрлица) — считаем по тем же правилам, что и в реестрах.
      let enhancedActive = 0;
      try {
        const enhancedRows = await fetchAllByDepartment<any>(
          ({ department, onlyNullDepartment, excludeDepartments }) => {
            let q = supabase
              .from('juridical_persons')
              .select('id,status_code,status_raw,prescription_deadline,unscheduled_prescription_check,enhanced_regime_1_until,enhanced_regime_2_until,enhanced_inspection_1_date,enhanced_inspection_2_date,intensified_control_until,intensified_control_check')
              .or('enhanced_regime_1_until.not.is.null,enhanced_regime_2_until.not.is.null,intensified_control_until.not.is.null');
            if (department) q = q.eq('department', department);
            if (onlyNullDepartment) q = q.is('department', null);
            if (excludeDepartments) q = q.not('department', 'in', pgrestInList(excludeDepartments));
            return q;
          },
          { department: filter || null }
        );
        enhancedActive = enhancedRows.filter((r) => isEnhancedStageActive(r)).length;
      } catch (e) {
        console.error('Ошибка подсчёта усиленного режима:', e);
      }

      setStats({
        juridical: jRes.count ?? 0,
        apartment: aRes.count ?? 0,
        fires: fRes.count ?? 0,
        ignitions: iRes.count ?? 0,
        overdueActs: overdueRes.count ?? 0,
        warningActs: warningRes.count ?? 0,
        enhancedActive,
      });
    } catch (err) {
      console.error('Ошибка загрузки статистики:', err);
    } finally {
      setLoading(false);
    }
  }

  const overdueAnim = useCountUp(stats.overdueActs);
  const warningAnim = useCountUp(stats.warningActs);
  const enhancedAnim = useCountUp(stats.enhancedActive);

  const todayLabel = new Date().toLocaleDateString('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const displayName = profile?.full_name || profile?.email?.split('@')[0] || '';

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-[28px] border border-ink-800/40 bg-gradient-to-br from-ink-900 via-ink-950 to-[#3b0a1c] p-6 text-white shadow-lift sm:p-8 animate-fade-up">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-1/3 h-64 w-64 rounded-full bg-amber-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -left-16 bottom-0 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
        <LogoMark className="pointer-events-none absolute -bottom-8 -right-6 hidden h-56 w-56 rotate-12 opacity-[0.08] sm:block" />

        <div className="relative flex flex-col gap-6 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-amber-200 backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" />
              Государственный пожарный надзор · Закон ПМР
            </span>
            <h1 className="mt-4 font-display text-[26px] font-extrabold leading-tight tracking-tight sm:text-4xl">
              {greeting()}
              {displayName ? (
                <>
                  , <span className="bg-gradient-to-r from-rose-300 via-amber-200 to-amber-300 bg-clip-text text-transparent">{displayName}</span>
                </>
              ) : ''}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-ink-300 sm:text-[15px]">
              Сводка по реестрам, срокам актов и контролю проверок — всё в одном месте.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[12px] text-ink-300">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1 capitalize">
                <CalendarDays className="h-3.5 w-3.5 text-amber-300" />
                {todayLabel}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/5 px-2.5 py-1">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                {getRoleLabel(profile?.role)}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center xl:flex-col xl:items-end">
            <div className="w-full sm:w-60 [&_select]:!border-white/15 [&_select]:!bg-white/10 [&_select]:!text-white [&_select]:!shadow-none [&_option]:text-ink-900 [&_svg]:!text-ink-300">
              <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
            </div>
            {canEdit && (
              <div className="flex flex-wrap gap-2">
                {QUICK_ADD.map((q) => (
                  <Link
                    key={q.href}
                    to={q.href}
                    title={`Добавить: ${q.label}`}
                    className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-2.5 py-1.5 text-[12px] font-medium text-white backdrop-blur transition-colors hover:bg-white/20"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {q.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Registry stats */}
      <section className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 stagger">
        <StatCard title="Юр. лица и ИП" value={stats.juridical} subtitle="Реестр организаций и проверок" icon={Building2} color="blue" to="/juridical-persons" />
        <StatCard title="Многоэтажки" value={stats.apartment} subtitle="Многоквартирные дома" icon={Landmark} color="green" to="/apartment-buildings" />
        <StatCard title="Пожары" value={stats.fires} subtitle="Картотека пожаров" icon={ShieldAlert} color="red" to="/fires" />
        <StatCard title="Возгорания" value={stats.ignitions} subtitle="Картотека возгораний" icon={AlertTriangle} color="yellow" to="/ignitions" />
      </section>

      {/* Deadlines + quick links */}
      <section className="grid gap-4 lg:grid-cols-3">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-1 lg:grid-cols-1">
          <Link
            to={`/juridical-persons?${deptFilter === 'Все' ? '' : `dept=${encodeURIComponent(deptFilter)}&`}overdue=1`}
            className="group relative overflow-hidden rounded-2xl border border-rose-200/70 dark:border-rose-500/20 bg-gradient-to-br from-rose-50 via-white to-white dark:from-rose-500/10 dark:via-ink-900 dark:to-ink-900 p-5 shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift"
          >
            <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-rose-500/20 blur-2xl" />
            <div className="relative flex items-start justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-rose-600 dark:text-rose-300">Акты — просрочено</p>
                <p className="mt-1.5 font-display text-4xl font-extrabold tracking-tight text-ink-900 dark:text-white">{overdueAnim}</p>
                <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">Срок предписания истёк, проверка не назначена</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-rose-500 to-red-600 text-white shadow-lg shadow-rose-500/30 transition-transform duration-300 group-hover:scale-110">
                <Clock className="h-5 w-5" />
              </span>
            </div>
          </Link>

          <Link
            to={`/juridical-persons${deptFilter === 'Все' ? '' : `?dept=${encodeURIComponent(deptFilter)}`}`}
            className="group relative overflow-hidden rounded-2xl border border-amber-200/70 dark:border-amber-500/20 bg-gradient-to-br from-amber-50 via-white to-white dark:from-amber-500/10 dark:via-ink-900 dark:to-ink-900 p-5 shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift"
          >
            <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-amber-500/20 blur-2xl" />
            <div className="relative flex items-start justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-amber-600 dark:text-amber-300">Акты — на контроле</p>
                <p className="mt-1.5 font-display text-4xl font-extrabold tracking-tight text-ink-900 dark:text-white">{warningAnim}</p>
                <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">До срока предписания ≤ 2 дней</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg shadow-amber-500/30 transition-transform duration-300 group-hover:scale-110">
                <CheckCircle2 className="h-5 w-5" />
              </span>
            </div>
          </Link>

          <Link
            to={`/juridical-persons${deptFilter === 'Все' ? '' : `?dept=${encodeURIComponent(deptFilter)}`}`}
            className="group relative overflow-hidden rounded-2xl border border-violet-200/70 dark:border-violet-500/20 bg-gradient-to-br from-violet-50 via-white to-white dark:from-violet-500/10 dark:via-ink-900 dark:to-ink-900 p-5 shadow-soft transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lift sm:col-span-2 lg:col-span-1"
          >
            <div className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full bg-violet-500/20 blur-2xl" />
            <div className="relative flex items-start justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-violet-600 dark:text-violet-300">Усиленный контроль</p>
                <p className="mt-1.5 font-display text-4xl font-extrabold tracking-tight text-ink-900 dark:text-white">{enhancedAnim}</p>
                <p className="mt-1 text-xs text-ink-500 dark:text-ink-400">Активные незакрытые этапы (юр. лица)</p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white shadow-lg shadow-violet-500/30 transition-transform duration-300 group-hover:scale-110">
                <ShieldCheck className="h-5 w-5" />
              </span>
            </div>
          </Link>
        </div>

        <div className="card p-5 lg:col-span-2 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">Реестры</h2>
              <p className="text-xs text-ink-500 dark:text-ink-400">Быстрый переход к разделам</p>
            </div>
            <Link to="/juridical-persons" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-rose-300 hover:underline">
              Все проверки <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {QUICK_LINKS.map((q) => (
              <Link
                key={q.href}
                to={q.href}
                className="group flex items-center gap-3 rounded-2xl border border-ink-200/70 dark:border-ink-800/70 bg-white/70 dark:bg-ink-900/50 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-200 dark:hover:border-brand-500/30 hover:shadow-soft"
              >
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${q.tone} text-white shadow-md transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3`}>
                  <q.icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink-900 dark:text-white">{q.title}</span>
                  <span className="block truncate text-[11px] text-ink-500 dark:text-ink-400">{q.desc}</span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-ink-300 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-500" />
              </Link>
            ))}
            {profile && canViewManagerDashboard(profile.role as UserRole) && (
              <Link
                to="/manager-dashboard"
                className="group flex items-center gap-3 rounded-2xl border border-brand-200/70 dark:border-brand-500/20 bg-gradient-to-br from-brand-50/80 to-white dark:from-brand-500/10 dark:to-ink-900 p-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-soft"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-ink-800 to-ink-950 text-white shadow-md transition-transform duration-300 group-hover:scale-110">
                  <ShieldCheck className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink-900 dark:text-white">
                    {profile.role === 'department_head' ? 'Обзор подразделения' : 'Обзор руководителя'}
                  </span>
                  <span className="block truncate text-[11px] text-ink-500 dark:text-ink-400">
                    {profile.role === 'department_head'
                      ? 'Аналитика по вашему подразделению'
                      : 'Аналитика по подразделениям'}
                  </span>
                </span>
                <ArrowUpRight className="h-4 w-4 text-ink-300 transition-all duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-brand-500" />
              </Link>
            )}
          </div>
        </div>
      </section>

      {loading && (
        <p className="text-center text-xs text-ink-400">Обновление данных…</p>
      )}
    </div>
  );
}
