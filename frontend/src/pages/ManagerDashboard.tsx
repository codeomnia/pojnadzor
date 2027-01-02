import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { PageHeader } from '@/components/PageHeader';
import { StatCard } from '@/components/layout';
import { getVisibleDepartments, DEPARTMENTS, type UserRole } from '@/types';
import { fetchAllByDepartment, fetchAllRows, pgrestInList, type DepartmentScope } from '@/lib/fetchAll';
import { isEnhancedStageActive, isOverdueAct, isWarningAct } from '@/lib/deadlines';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Building2,
  BarChart3,
  FileText,
} from 'lucide-react';

export default function ManagerDashboardPage() {
  const { profile } = useAuth();
  const [stats, setStats] = useState<any>(null);
  const [deptStats, setDeptStats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const isDepartmentHead = profile?.role === 'department_head';

  useEffect(() => {
    loadStats();
  }, [profile?.role, profile?.department]);

  async function loadStats() {
    setLoading(true);

    try {
      // Загружаем полные выборки с пагинацией (range), а не один запрос:
      // PostgREST отдаёт максимум max-rows (1000) строк за запрос, из-за чего
      // прежние итоги и разбивка по подразделениям занижались.
      const buildScoped = (table: string, select: string, scope: DepartmentScope) => {
        let q = supabase.from(table).select(select).order('id', { ascending: true });
        if (scope.department) q = q.eq('department', scope.department);
        if (scope.onlyNullDepartment) q = q.is('department', null);
        if (scope.excludeDepartments) {
          q = q.not('department', 'in', pgrestInList(scope.excludeDepartments));
        }
        return q;
      };

      const jpFields =
        'id, department, prescription_deadline, unscheduled_prescription_check, status, status_raw, status_code, enhanced_regime_1_until, enhanced_regime_2_until, enhanced_inspection_1_date, enhanced_inspection_2_date, intensified_control_until, intensified_control_check';

      const [jp, ab, fires, ign, zones] = await Promise.all([
        fetchAllByDepartment<any>((scope) =>
          buildScoped('juridical_persons', jpFields, scope)
        ),
        // apartment_buildings — представление; select('*') не падает до миграции 007
        // (колонка unscheduled_prescription_check появляется после неё).
        fetchAllByDepartment<any>((scope) => buildScoped('apartment_buildings', '*', scope)),
        fetchAllByDepartment<any>((scope) =>
          buildScoped('fires', 'id, department, damage_amount', scope)
        ),
        fetchAllByDepartment<any>((scope) =>
          buildScoped('ignitions', 'id, department, area_sqm', scope)
        ),
        fetchAllRows<any>(() => supabase.from('zones').select('*').order('id'), 1000),
      ]);

      const now = new Date();
      now.setHours(0, 0, 0, 0);

      // Просроченные акты и акты на контроле — по тем же правилам, что светофор.
      const overdueJP = jp.filter((d) => isOverdueAct(d, now)).length;
      const warningJP = jp.filter((d) => isWarningAct(d, now)).length;

      // Усиленный контроль — только активные (идущие, незакрытые) этапы.
      const intensifiedCount =
        jp.filter((d) => isEnhancedStageActive(d, now)).length +
        ab.filter((d) => isEnhancedStageActive(d, now)).length;

      const totalDamage = fires.reduce(
        (sum, d) => sum + (Number(d.damage_amount) || 0),
        0
      );

      setStats({
        totalJP: jp.length,
        totalAB: ab.length,
        totalFires: fires.length,
        totalIgnitions: ign.length,
        totalZones: zones.length,
        overdueActs: overdueJP,
        warningActs: warningJP,
        intensifiedControl: intensifiedCount,
        totalDamage: totalDamage.toLocaleString('ru-RU'),
      });

      // Статистика по подразделениям — по уже загруженным данным
      // (RLS ограничивает выборку доступными пользователю подразделениями)
      const visibleDepts = getVisibleDepartments(profile?.role as UserRole, profile?.department);
      const deptList = visibleDepts.length > 0 ? visibleDepts : DEPARTMENTS;

      const deptData = deptList.map((dept) => {
        const jpDept = jp.filter((d) => d.department === dept);
        const abDept = ab.filter((d) => d.department === dept);
        const firesDept = fires.filter((d) => d.department === dept);

        return {
          department: dept,
          juridical_persons: jpDept.length,
          apartment_buildings: abDept.length,
          fires: firesDept.length,
          overdue_acts: jpDept.filter((d) => isOverdueAct(d, now)).length,
          total_damage: firesDept.reduce(
            (sum, d) => sum + (Number(d.damage_amount) || 0),
            0
          ),
        };
      });

      setDeptStats(deptData);
    } catch (err) {
      console.error('Ошибка загрузки статистики руководителя:', err);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex gap-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-8 w-24 animate-pulse rounded bg-gray-200" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isDepartmentHead ? 'Обзор подразделения' : 'Обзор руководителя'}
        subtitle={
          isDepartmentHead
            ? 'Контроль исполнения Закона ПМР по вашему подразделению'
            : 'Контроль исполнения Закона ПМР по всем подразделениям ГПН'
        }
        icon={BarChart3}
        tone="from-ink-800 to-ink-950"
      />

      {/* Общая статистика */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatCard title="Юр. лица и ИП" value={stats?.totalJP ?? 0} icon={Building2} />
        <StatCard title="Многоэтажки" value={stats?.totalAB ?? 0} icon={FileText} />
        <StatCard title="Пожары" value={stats?.totalFires ?? 0} icon={AlertTriangle} color="red" />
        <StatCard title="Возгорания" value={stats?.totalIgnitions ?? 0} icon={AlertTriangle} color="yellow" />
        <StatCard title="Зон инспекторов" value={stats?.totalZones ?? 0} icon={ShieldAlert} />
        <StatCard title="Просроченные акты" value={stats?.overdueActs ?? 0} icon={AlertTriangle} color="red" />
        <StatCard title="Акты на контроле" value={stats?.warningActs ?? 0} icon={CheckCircle2} color="yellow" />
        <StatCard title="Усиленный контроль" value={stats?.intensifiedControl ?? 0} icon={ShieldAlert} color="yellow" />
        <StatCard title="Общий ущерб (руб.)" value={stats?.totalDamage ?? '0'} icon={BarChart3} />
      </div>

      {/* Статистика по подразделениям */}
      <div className="card">
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900">По подразделениям</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="table-header">Подразделение</th>
                <th className="table-header">Юр. лица</th>
                <th className="table-header">Многоэтажки</th>
                <th className="table-header">Пожары</th>
                <th className="table-header">Просроч. акты</th>
                <th className="table-header">Ущерб (руб.)</th>
              </tr>
            </thead>
            <tbody>
              {deptStats.map((d) => (
                <tr key={d.department} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="table-cell font-medium">{d.department}</td>
                  <td className="table-cell">{d.juridical_persons}</td>
                  <td className="table-cell">{d.apartment_buildings}</td>
                  <td className="table-cell">{d.fires}</td>
                  <td className="table-cell">
                    {d.overdue_acts > 0 ? (
                      <span className="text-red-600 font-medium">{d.overdue_acts}</span>
                    ) : (
                      <span className="text-gray-400">{d.overdue_acts}</span>
                    )}
                  </td>
                  <td className="table-cell">{d.total_damage.toLocaleString('ru-RU')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Закон ПМР — справочник */}
      <div className="card">
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900">Ключевые нормы Закона ПМР (ред. от 11.07.2026)</h2>
        </div>
        <div className="divide-y divide-gray-100 p-4">
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="label !mb-0">ст. 8</p>
              <p className="text-sm text-gray-900">Периодичность плановых проверок</p>
              <p className="text-sm text-gray-600">Не чаще 1 раза в 3 года.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="label !mb-0">ст. 7</p>
              <p className="text-sm text-gray-900">Сроки проведения проверок</p>
              <p className="text-sm text-gray-600">Плановая — до 1 месяца; внеплановая — до 15 раб. дней.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="label !mb-0">ст. 7-1</p>
              <p className="text-sm text-gray-900">Уведомление Прокуратуры</p>
              <p className="text-sm text-gray-600">О внеплановой проверке — в день подписания приказа.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="label !mb-0">ст. 10</p>
              <p className="text-sm text-gray-900">Оформление актов</p>
              <p className="text-sm text-gray-600">Плановая — 10 раб. дней; внеплановая — 3 раб. дня. Вручение под расписку — 3 раб. дня; по почте — 5 раб. дней.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="label !mb-0">ст. 8</p>
              <p className="text-sm text-gray-900">Усиленный режим контроля</p>
              <p className="text-sm text-gray-600">I-перевод — 3 мес. со дня внеплановой проверки исполнения предписания, затем II-перевод — ещё 3 мес.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
        </div>
      </div>
    </div>
  );
}



