import { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import {
  StatCard,
  DepartmentFilter,
  StatusBadge,
} from '@/components/layout';
import { formatDate, DEPARTMENTS, ROLE_LABELS, type UserRole } from '@/types';
import {
  UserPlus,
  UserCheck,
  UserX,
  Users,
  ShieldCheck,
  Search,
  Save,
} from 'lucide-react';
import { Button } from '@/components/ui/button';

type Role = UserRole;

interface UserRow {
  id: string;
  email: string | null;
  full_name: string | null;
  department: string | null;
  role: Role;
  zone_id: number | null;
  telegram_chat_id: string | null;
  created_at: string;
}

export default function UserManagementPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [zones, setZones] = useState<{ id: number; zone_number: number; name: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('Все');
  const [search, setSearch] = useState('');

  // Редактирование пользователя
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRole, setEditRole] = useState<Role>('inspector');
  const [editDept, setEditDept] = useState<string>('');
  const [editZone, setEditZone] = useState<number | null>(null);
  const [editTelegram, setEditTelegram] = useState('');

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [usersRes, zonesRes] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at', { ascending: false }),
        supabase.from('zones').select('id, zone_number, name').order('zone_number'),
      ]);

      if (usersRes.error) throw usersRes.error;
      if (zonesRes.error) throw zonesRes.error;

      setUsers(usersRes.data ?? []);
      setZones(zonesRes.data ?? []);
    } catch (err: any) {
      setError(err.message || 'Ошибка загрузки пользователей');
    } finally {
      setLoading(false);
    }
  }

  const filtered = users.filter((u) => {
    if (deptFilter !== 'Все' && u.department !== deptFilter) return false;
    if (search) {
      const s = search.toLowerCase();
      return (
        (u.email ?? '').toLowerCase().includes(s) ||
        (u.full_name ?? '').toLowerCase().includes(s) ||
        (u.department ?? '').toLowerCase().includes(s)
      );
    }
    return true;
  });

  function openEdit(user: UserRow) {
    setEditingId(user.id);
    setEditRole(user.role);
    setEditDept(user.department ?? '');
    setEditZone(user.zone_id);
    setEditTelegram(user.telegram_chat_id ?? '');
  }

  async function handleSave() {
    setSaving(true);
    setError('');
    try {
      const updates: Record<string, any> = {
        role: editRole,
        department: editDept || null,
        zone_id: editZone,
        telegram_chat_id: editTelegram || null,
        updated_at: new Date().toISOString(),
      };

      const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', editingId);

      if (error) throw error;

      setEditingId(null);
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!window.confirm('Удалить пользователя?')) return;
    try {
      const { error } = await supabase.from('profiles').delete().eq('id', id);
      if (error) throw error;
      await loadData();
    } catch (err: any) {
      setError(err.message || 'Ошибка удаления');
    }
  }

  const roleLabels: Record<Role, string> = ROLE_LABELS;

  const roleColors: Record<Role, string> = {
    inspector: 'bg-blue-100 text-blue-700 border-blue-200',
    department_head: 'bg-teal-100 text-teal-700 border-teal-200',
    head: 'bg-purple-100 text-purple-700 border-purple-200',
    admin: 'bg-red-100 text-red-700 border-red-200',
  };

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
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink-900 dark:text-white sm:text-[28px]">Пользователи и роли</h1>
          <p className="text-sm text-ink-500 dark:text-ink-400">
            Управление доступом сотрудников ГПН к системе ПожНадзор
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingId(null);
            setEditRole('inspector');
            setEditDept('');
            setEditZone(null);
            setEditTelegram('');
          }}
          variant="default"
        >
          <UserPlus className="h-4 w-4 mr-2" /> Добавить пользователя
        </Button>
      </div>

      {error && (
        <div className="p-3 rounded bg-red-50 text-red-700 text-sm border border-red-100">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <StatCard title="Всего пользователей" value={users.length} icon={UserPlus} />
        <StatCard
          title="Инспекторы ГПН"
          value={users.filter((u) => u.role === 'inspector').length}
          icon={UserCheck}
        />
        <StatCard
          title="Начальники отделений"
          value={users.filter((u) => u.role === 'department_head').length}
          icon={Users}
        />
        <StatCard
          title="Руководители"
          value={users.filter((u) => u.role === 'head').length}
          icon={ShieldCheck}
        />
        <StatCard
          title="Администраторы"
          value={users.filter((u) => u.role === 'admin').length}
          icon={UserX}
        />
      </div>

      {/* Форма создания/редактирования пользователя */}
      <div className="card">
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3">
          <h2 className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-ink-900 dark:text-white">
            {editingId ? <UserCheck className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
            {editingId ? 'Редактировать пользователя' : 'Новый пользователь'}
          </h2>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-2">
              <label className="label !mb-0">
                Электронная почта
              </label>
              <input
                type="email"
                id="new_email"
                className="input-field"
                placeholder="name@example.com"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                ФИО
              </label>
              <input
                type="text"
                id="new_full_name"
                className="input-field"
                placeholder="Иванов Иван Иванович"
              />
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Роль
              </label>
              <select
                id="new_role"
                value={editRole}
                onChange={(e) => setEditRole(e.target.value as Role)}
                className="input-field"
              >
                <option value="inspector">Инспектор ГПН</option>
                <option value="department_head">Начальник отделения ГПН</option>
                <option value="head">Руководитель</option>
                <option value="admin">Администратор</option>
              </select>
              {editRole === 'department_head' && (
                <p className="text-xs text-ink-500 dark:text-ink-400">
                  Видит только своё подразделение. Для «СВПЧ - 8» дополнительно доступно «ОВПП Днестровск».
                </p>
              )}
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Подразделение
              </label>
              <select
                id="new_dept"
                value={editDept}
                onChange={(e) => setEditDept(e.target.value)}
                className="input-field"
              >
                <option value="">— не указано —</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="label !mb-0">
                Зона инспектора
              </label>
              <select
                id="new_zone"
                value={editZone ?? ''}
                onChange={(e) => setEditZone(e.target.value ? Number(e.target.value) : null)}
                className="input-field"
              >
                <option value="">— не выбрана —</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    Zona {z.zone_number} {z.name ? `— ${z.name}` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <label className="label !mb-0">
                Telegram chat ID
              </label>
              <input
                type="text"
                id="new_telegram"
                value={editTelegram}
                onChange={(e) => setEditTelegram(e.target.value)}
                className="input-field"
                placeholder="123456789"
              />
            </div>
          </div>

          <div className="flex gap-3 pt-4">
            <Button onClick={handleSave} loading={saving} disabled={!editingId}>
              <Save className="h-4 w-4 mr-2" /> Сохранить
            </Button>
            <Button
              onClick={() => setEditingId(null)}
              variant="secondary"
              disabled={!editingId}
            >
              Отмена
            </Button>
          </div>
        </div>
      </div>

      {/* Таблица пользователей */}
      <div className="card overflow-hidden">
        <div className="border-b border-ink-200/70 dark:border-ink-800/70 bg-ink-50/60 dark:bg-ink-900/60 px-4 py-3 flex flex-col md:flex-row md:items-center gap-3">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-gray-400" />
            <input
              type="text"
              placeholder="Поиск по email, ФИО, отделу…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="input-field w-full md:w-64"
            />
          </div>
          <DepartmentFilter value={deptFilter as any} onChange={setDeptFilter} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200">
                <th className="table-header">Email</th>
                <th className="table-header">ФИО</th>
                <th className="table-header">Роль</th>
                <th className="table-header">Подразделение</th>
                <th className="table-header">Зона</th>
                <th className="table-header">Telegram</th>
                <th className="table-header">Создан</th>
                <th className="table-header hidden md:table-cell">Действие</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((user) => (
                <tr key={user.id} className="border-b border-gray-100 hover:bg-gray-50">
                  <td className="table-cell">
                    {user.email || '—'}
                  </td>
                  <td className="table-cell">{user.full_name || '—'}</td>
                  <td className="table-cell">
                    <StatusBadge status={user.role} />
                  </td>
                  <td className="table-cell">{user.department || '—'}</td>
                  <td className="table-cell">
                    {user.zone_id ? `Zona ${user.zone_id}` : '—'}
                  </td>
                  <td className="table-cell">
                    {user.telegram_chat_id ? (
                      <span className="text-xs text-green-600">
                        {user.telegram_chat_id}
                      </span>
                    ) : (
                      <span className="text-gray-400 text-xs">—</span>
                    )}
                  </td>
                  <td className="table-cell">{formatDate(user.created_at)}</td>
                  <td className="table-cell hidden md:table-cell">
                    <Button
                      onClick={() => openEdit(user)}
                      variant="ghost"
                      size="sm"
                    >
                      <UserCheck className="h-3 w-3 mr-1" />
                      Редактировать
                    </Button>
                    {user.role !== 'admin' && (
                      <Button
                        onClick={() => handleDelete(user.id)}
                        variant="danger"
                        size="sm"
                        className="ml-2"
                      >
                        <UserX className="h-3 w-3 mr-1" />
                        Удалить
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan="8" className="table-cell text-center text-gray-500 py-4">
                    Пользователи не найдены
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function tableHeader() {
  return 'px-6 py-3 text-left label !mb-0 tracking-wider border-b border-gray-200';
}

