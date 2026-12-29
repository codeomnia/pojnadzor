import { useAuth } from '@/hooks/useAuth';
import TelegramSettings from '@/components/TelegramSettings';
import { canSeeAllDepartments } from '@/types';

export default function TelegramSettingsPage() {
  const { profile } = useAuth();
  const department = profile?.department || 'Все';

  if (!canSeeAllDepartments(profile?.role as any) && department === 'Все') {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <div className="w-8 h-8 rounded bg-red-50 flex items-center justify-center mb-2">
          <span className="text-red-600">⚠</span>
        </div>
        <h2 className="text-sm font-medium text-gray-900">Не указано подразделение</h2>
        <p className="text-sm text-ink-500 dark:text-ink-400 mt-1">
          Обратитесь к администратору для назначения подразделения.
        </p>
      </div>
    );
  }

  return <TelegramSettings department={department} />;
}
