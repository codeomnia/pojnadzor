import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import {
  StatCard,
  DepartmentFilter,
  ActDeadlineBadge,
} from '@/components/layout';
import { addWorkingDays, formatDate, canSeeAllDepartments, DEPARTMENTS, type Department } from '@/types';
import {
  Calendar,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Building2,
  BarChart3,
  FileText,
} from 'lucide-react';

export default function ManagerDashboardPage() {
  const [stats, setStats] = useState<any>(null);
  const [deptStats, setDeptStats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDept, setSelectedDept] = useState<Department | 'Все'>('Все');

  useEffect(() => {
    loadStats();
  }, [selectedDept]);

  async function loadStats() {
    setLoading(true);

    // Общая статистика по всем подразделениям
    const [jpRes, abRes, firesRes, ignRes, zonesRes] = await Promise.all([
      supabase.from('juridical_persons').select('id, department, prescription_deadline, intensified_control_until, status'),
      supabase.from('apartment_buildings').select('id, department, prescription_deadline, intensified_control_until'),
      supabase.from('fires').select('id, department, damage_amount'),
      supabase.from('ignitions').select('id, department, area_sqm'),
      supabase.from('zones').select('*'),
    ]);

    const jp = jpRes.data ?? [];
    const ab = abRes.data ?? [];
    const fires = firesRes.data ?? [];
    const ign = ignRes.data ?? [];
    const zones = zonesRes.data ?? [];

    const now = new Date();
    now.setHours(0, 0, 0, 0);

    const overdueJP = jp.filter(
      (d) =>
        d.prescription_deadline &&
        new Date(d.prescription_deadline) < now
    ).length;

    const warningJP = jp.filter((d) => {
      if (!d.prescription_deadline) return false;
      const deadline = addWorkingDays(new Date(d.prescription_deadline), 10);
      const dNow = new Date();
      dNow.setHours(0, 0, 0, 0);
      deadline.setHours(0, 0, 0, 0);
      const diff = (deadline.getTime() - dNow.getTime()) / (1000 * 60 * 60 * 24);
      return diff <= 2 && diff >= 0;
    }).length;

    const intensifiedCount = [
      ...jp.filter((d) => d.intensified_control_until),
      ...ab.filter((d) => d.intensified_control_until),
    ].length;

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

    // Статистика по подразделениям
    const deptList = canSeeAllDepartments('head')
      ? DEPARTMENTS
      : [selectedDept === 'Все' ? DEPARTMENTS[0] : selectedDept];

    const deptData = await Promise.all(
      deptList.map(async (dept) => {
        const [jpD, abD, firesD] = await Promise.all([
          supabase.from('juridical_persons').select('id, prescription_deadline, intensified_control_until').eq('department', dept),
          supabase.from('apartment_buildings').select('id, prescription_deadline, intensified_control_until').eq('department', dept),
          supabase.from('fires').select('damage_amount').eq('department', dept),
        ]);

        const jpDept = jpD.data ?? [];
        const abDept = abD.data ?? [];
        const firesDept = firesD.data ?? [];

        const overdue = jpDept.filter(
          (d) => d.prescription_deadline && new Date(d.prescription_deadline) < now
        ).length;

        return {
          department: dept,
          juridical_persons: jpDept.length,
          apartment_buildings: abDept.length,
          fires: firesDept.length,
          overdue_acts: overdue,
          total_damage: firesDept.reduce(
            (sum, d) => sum + (Number(d.damage_amount) || 0),
            0
          ),
        };
      })
    );

    setDeptStats(deptData);
    setLoading(false);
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
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Руководитель — обзор по подразделениям</h1>
        <p className="text-sm text-gray-500">
          Контроль исполнения Закона ПМР по всем отделениям ГПН
        </p>
      </div>

      {/* Общая статистика */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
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
      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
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
      <div className="rounded-lg border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 bg-gray-50 px-4 py-3">
          <h2 className="text-sm font-semibold text-gray-900">Ключевые нормы Закона ПМР (ред. от 11.07.2026)</h2>
        </div>
        <div className="divide-y divide-gray-100 p-4">
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="text-xs font-medium text-gray-500 uppercase">ст. 8</p>
              <p className="text-sm text-gray-900">Периодичность плановых проверок</p>
              <p className="text-sm text-gray-600">Не чаще 1 раза в 3 года.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="text-xs font-medium text-gray-500 uppercase">ст. 7</p>
              <p className="text-sm text-gray-900">Сроки проведения проверок</p>
              <p className="text-sm text-gray-600">Плановая — до 1 месяца; внеплановая — до 15 раб. дней.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="text-xs font-medium text-gray-500 uppercase">ст. 7-1</p>
              <p className="text-sm text-gray-900">Уведомление Прокуратуры</p>
              <p className="text-sm text-gray-600">О внеплановой проверке — в день подписания приказа.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="text-xs font-medium text-gray-500 uppercase">ст. 10</p>
              <p className="text-sm text-gray-900">Оформление актов</p>
              <p className="text-sm text-gray-600">Плановая — 10 раб. дней; внеплановая — 3 раб. дня. Вручение под расписку — 3 раб. дня; по почте — 5 раб. дней.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
          <div className="flex justify-between items-start py-2">
            <div>
              <p className="text-xs font-medium text-gray-500 uppercase">ст. 8</p>
              <p className="text-sm text-gray-900">Усиленный режим контроля</p>
              <p className="text-sm text-gray-600">До 3 мес. при неисполнении предписания; до 6 мес. при повторных нарушениях.</p>
            </div>
            <CheckCircle2 className="h-5 w-5 text-gray-400" />
          </div>
        </div>
      </div>
    </div>
  );
}

type Department = typeof DEPARTMENTS[number];

function tableHeader() {
  return 'px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200';
}

