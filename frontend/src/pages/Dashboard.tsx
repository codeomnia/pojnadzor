import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import {
  StatCard,
  DepartmentFilter,
  ActDeadlineBadge,
} from '@/components/layout';
import {
  Building2,
  Landmark,
  ShieldAlert,
  AlertTriangle,
  Clock,
  CheckCircle2,
  FileText,
} from 'lucide-react';
import { formatDate, DEPARTMENTS } from '@/types';

interface DashboardStats {
  juridical: number;
  apartment: number;
  fires: number;
  ignitions: number;
  overdueActs: number;
  warningActs: number;
}

export function Dashboard() {
  const [stats, setStats] = useState<DashboardStats>({
    juridical: 0,
    apartment: 0,
    fires: 0,
    ignitions: 0,
    overdueActs: 0,
    warningActs: 0,
  });
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<Department | 'Все'>('Все');

  useEffect(() => {
    loadStats();
  }, [deptFilter]);

  async function loadStats() {
    const filter = deptFilter === 'Все' ? '' : deptFilter;
    const baseQuery = (table: string) =>
      supabase.from(table).select('id', { count: 'exact', head: true });

    const queries: Promise<{ count: number | null; error: any }>[] = [
      baseQuery('juridical_persons'),
      baseQuery('apartment_buildings'),
      baseQuery('fires'),
      baseQuery('ignitions'),
      supabase
        .from('juridical_persons')
        .select('prescription_deadline', { count: 'exact', head: true })
        .lt('prescription_deadline', new Date().toISOString().split('T')[0]),
      supabase
        .from('juridical_persons')
        .select('prescription_deadline', { count: 'exact', head: true })
        .gte(
          'prescription_deadline',
          new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0]
        )
        .lte(
          'prescription_deadline',
          new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0]
        ),
    ];

    if (filter) {
      queries.forEach((q, i) => {
        // re-run with filter for first 6 queries
      });
    }

    // Run per-table with department filter when needed
    const [
      jRes,
      aRes,
      fRes,
      iRes,
      overdueRes,
      warningRes,
    ] = await Promise.all([
      supabase
        .from('juridical_persons')
        .select('id', { count: 'exact', head: true })
        .maybeFilter('department', 'eq', filter || undefined),
      supabase
        .from('apartment_buildings')
        .select('id', { count: 'exact', head: true })
        .maybeFilter('department', 'eq', filter || undefined),
      supabase
        .from('fires')
        .select('id', { count: 'exact', head: true })
        .maybeFilter('department', 'eq', filter || undefined),
      supabase
        .from('ignitions')
        .select('id', { count: 'exact', head: true })
        .maybeFilter('department', 'eq', filter || undefined),
      supabase
        .from('juridical_persons')
        .select('id', { count: 'exact', head: true })
        .lt('prescription_deadline', new Date().toISOString().split('T')[0])
        .maybeFilter('department', 'eq', filter || undefined),
      supabase
        .from('juridical_persons')
        .select('id', { count: 'exact', head: true })
        .gte(
          'prescription_deadline',
          new Date(Date.now() - 2 * 86400000).toISOString().split('T')[0]
        )
        .lte(
          'prescription_deadline',
          new Date(Date.now() + 2 * 86400000).toISOString().split('T')[0]
        )
        .maybeFilter('department', 'eq', filter || undefined),
    ]);

    setStats({
      juridical: jRes.count ?? 0,
      apartment: aRes.count ?? 0,
      fires: fRes.count ?? 0,
      ignitions: iRes.count ?? 0,
      overdueActs: overdueRes.count ?? 0,
      warningActs: warningRes.count ?? 0,
    });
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
        <h1 className="text-2xl font-bold text-gray-900">Дашборд</h1>
        <p className="text-sm text-gray-500">
          Обзор состояния государственного controła пожарного надзора по Закону ПМР
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="Юр. лица и ИП"
          value={stats.juridical}
          subtitle="Из выгрузки «Юр. лица»"
          icon={Building2}
        />
        <StatCard
          title="Многоэтажки"
          value={stats.apartment}
          subtitle="Из выгрузки «Многоэтажки»"
          icon={Landmark}
        />
        <StatCard
          title="Пожары"
          value={stats.fires}
          subtitle="Из выгрузки «Пожары»"
          icon={ShieldAlert}
          color="red"
        />
        <StatCard
          title="Возгорания"
          value={stats.ignitions}
          subtitle="Из выгрузки «Возгорания»"
          icon={AlertTriangle}
          color="yellow"
        />
        <StatCard
          title="Акты — просрочено"
          value={stats.overdueActs}
          subtitle="Срок оформления акта истёк"
          icon={Clock}
          color="red"
        />
        <StatCard
          title="Акты — на контроле"
          value={stats.warningActs}
          subtitle="До истечения срока ≤ 2 дней"
          icon={CheckCircle2}
          color="yellow"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <QuickCard
          title="Юр. лица"
          description="Реестр юридических лиц и ИП с данными о проверках"
          icon={Building2}
          href="/juridical-persons"
        />
        <QuickCard
          title="Многоэтажки"
          description="Реестр многоквартирных домов и нарушений"
          icon={Landmark}
          href="/apartment-buildings"
        />
        <QuickCard
          title="Пожары"
          description="Картотека пожаров и ущерба"
          icon={ShieldAlert}
          href="/fires"
          color="red"
        />
        <QuickCard
          title="Возгорания"
          description="Картотека возгораний"
          icon={AlertTriangle}
          href="/ignitions"
          color="yellow"
        />
        <QuickCard
          title="Контроль проверок"
          description="Сроки проверок и актов по Закону ПМР"
          icon={FileText}
          href="/inspections"
        />
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm">
        <h3 className="text-sm font-semibold text-gray-900 mb-3">
          Текущий фильтр подразделения:
        </h3>
        <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
      </div>
    </div>
  );
}

function QuickCard({
  title,
  description,
  icon: Icon,
  href,
  color = 'blue',
}: {
  title: string;
  description: string;
  icon: React.ElementType;
  href: string;
  color?: string;
}) {
  const colorMap: Record<string, string> = {
    blue: 'border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100',
    red: 'border-red-200 bg-red-50 text-red-600 hover:bg-red-100',
    yellow: 'border-yellow-200 bg-yellow-50 text-yellow-600 hover:bg-yellow-100',
  };
  return (
    <Link
      to={href}
      className={`group rounded-lg border p-4 hover:shadow-md transition-all ${colorMap[color]}`}
    >
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded flex items-center justify-center ${colorMap[color]}`}>
          <Icon className="h-5 w-5" />
        </div>
        <div>
          <h4 className="font-medium text-gray-900 group-hover:text-red-600 transition-colors">
            {title}
          </h4>
          <p className="text-xs text-gray-500 mt-0.5">{description}</p>
        </div>
        <span className="ml-auto text-gray-400 group-hover:text-gray-600">
          →
        </span>
      </div>
    </Link>
  );
}
