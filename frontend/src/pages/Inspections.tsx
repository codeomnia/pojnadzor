import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import {
  StatCard,
  DepartmentFilter,
  ActDeadlineBadge,
  StatusBadge,
  formatDate,
  DEPARTMENTS,
} from '@/components/layout';
import { addWorkingDays } from '@/types';
import {
  Calendar,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Search,
} from 'lucide-react';

type FilterValue = typeof DEPARTMENTS[number] | 'Все';

const ROW_LIMIT_DAYS = 10; // ст. 10: плановая — 10 раб. дней

export default function InspectionsPage() {
  const [data, setData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deptFilter, setDeptFilter] = useState<FilterValue>('Все');
  const [search, setSearch] = useState('');

  useEffect(() => {
    loadData();
  }, [deptFilter, search]);

  async function loadData() {
    setLoading(true);
    let query = supabase
      .from('juridical_persons')
      .select('*')
      .order('row_index', { ascending: true });

    if (deptFilter !== 'Все') {
      query = query.eq('department', deptFilter);
    }

    const { data: rows, error } = await query;
    if (error) {
      console.error(error);
      setData([]);
    } else {
      let filtered = rows ?? [];
      if (search) {
        const s = search.toLowerCase();
        filtered = filtered.filter(
          (r) =>
            (r.name ?? '').toLowerCase().includes(s) ||
            (r.department ?? '').toLowerCase().includes(s) ||
            (r.control_case_number ?? '').toLowerCase().includes(s) ||
            (r.control_case_raw ?? '').toLowerCase().includes(s)
        );
      }
      setData(filtered);
    }
    setLoading(false);
  }

  const overdueCount = data.filter(
    (d) =>
      d.prescription_deadline &&
      new Date(d.prescription_deadline) <
        addWorkingDays(new Date(), 0) &&
      new Date(d.prescription_deadline) < new Date()
  ).length;

  const warningCount = data.filter((d) => {
    if (!d.prescription_deadline) return false;
    const deadline = addWorkingDays(new Date(d.prescription_deadline), ROW_LIMIT_DAYS);
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    deadline.setHours(0, 0, 0, 0);
    const diff = (deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    return diff <= 2 && diff >= 0;
  }).length;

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
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Контроль проверок</h1>
          <p className="text-sm text-gray-500">
            Соблюдение сроков по Закону ПМР (ред. от 11.07.2026)
          </p>
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <DepartmentFilter value={deptFilter} onChange={setDeptFilter} />
        </div>
      </div>

      {/* Статистика */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard title="Всего юр. лиц" value={data.length} icon={Calendar} />
        <StatCard
          title="На усиленном контроле"
          value={data.filter((d) => d.intensified_control_until).length}
          icon={ShieldAlert}
          color="yellow"
        />
        <StatCard
          title="Акты — просрочено"
          value={overdueCount}
          icon={AlertTriangle}
          color="red"
        />
        <StatCard
          title="Акты — на контроле"
          value={warningCount}
          icon={CheckCircle2}
          color="yellow"
        />
      </div>

      {/* Таблица */}
      <div className="rounded-lg border border-gray-200 bg-white shadow-sm overflow-hidden">
        <div className="border-b border-gray-200 bg-gray-50 px-4 py-3 flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Поиск по наименованию, отделу, номеру дела…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field w-full md:w-64"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="table-header">№ п/п</th>
                <th className="table-header">Наименование</th>
                <th className="table-header">Подразделение</th>
                <th className="table-header">Зона</th>
                <th className="table-header">№ контрольно-надз. дела</th>
                <th className="table-header">Срок предписания</th>
                <th className="table-header">Статус акта (плановая)</th>
                <th className="table-header">Усиленный контроль</th>
                <th className="table-header hidden md:table-cell">Действие</th>
              </tr>
            </thead>
            <tbody>
              {data.map((row) => {
                const deadline = row.prescription_deadline
                  ? addWorkingDays(new Date(row.prescription_deadline), ROW_LIMIT_DAYS)
                  : null;
                const isOverdue =
                  deadline && new Date(deadline) < new Date();
                return (
                  <tr key={row.id} className="border-b border-gray-100 hover:bg-gray-50">
                    <td className="table-cell">{row.row_index}</td>
                    <td className="table-cell">
                      <Link
                        to={`/juridical-persons/${row.id}`}
                        className="text-red-600 hover:underline font-medium"
                      >
                        {row.name || '—'}
                      </Link>
                    </td>
                    <td className="table-cell">{row.department}</td>
                    <td className="table-cell">
                      {row.control_case_zone ?? '—'}
                    </td>
                    <td className="table-cell">
                      {row.control_case_number ?? row.control_case_raw ?? '—'}
                    </td>
                    <td className="table-cell">
                      {formatDate(row.prescription_deadline)}
                    </td>
                    <td className="table-cell">
                      {row.prescription_deadline ? (
                        <ActDeadlineBadge
                          status={isOverdue ? 'overdue' : 'on_time'}
                        />
                      ) : (
                        <span className="text-gray-400 text-xs">—</span>
                      )}
                    </td>
                    <td className="table-cell">
                      {row.intensified_control_until ? (
                        <span className="text-xs font-medium text-orange-600">
                          до {formatDate(row.intensified_control_until)}
                        </span>
                      ) : (
                        <span className="text-gray-400 text-xs">—</span>
                      )}
                    </td>
                    <td className="table-cell hidden md:table-cell">
                      <Link
                        to={`/juridical-persons/${row.id}`}
                        className="text-sm text-red-600 hover:underline"
                      >
                        Открыть
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {data.length === 0 && (
                <tr>
                  <td colSpan="9" className="table-cell text-center text-gray-500 py-4">
                    Записей не найдено
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {data.length > 0 && (
          <div className="border-t border-gray-200 bg-gray-50 px-4 py-3 flex items-center justify-between text-xs text-gray-500">
            <span>Показано записей: {data.length}</span>
            <span>
              ст. 10: плановая проверка — акт оформляется до {ROW_LIMIT_DAYS} рабочих дней
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function tableHeader() {
  return 'px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider border-b border-gray-200';
}
