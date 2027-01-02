import { createBrowserRouter, RouterProvider, Outlet, Navigate, useLocation } from 'react-router-dom';
import React from 'react';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { ThemeProvider } from '@/hooks/useTheme';
import { LoginPage } from '@/pages/Login';
import { Dashboard } from '@/pages/Dashboard';
import { JuridicalPersonsPage } from '@/pages/JuridicalPersons';
import InspectionCard from '@/pages/InspectionCard';
import { ApartmentBuildingsPage } from '@/pages/ApartmentBuildings';
import ApartmentBuildingCard from '@/pages/ApartmentBuildingCard';
import { FiresPage } from '@/pages/Fires';
import FireCard from '@/pages/FireCard';
import { IgnitionsPage } from '@/pages/Ignitions';
import IgnitionCard from '@/pages/IgnitionCard';
import ManagerDashboardPage from '@/pages/ManagerDashboard';
import FireStatsPage from '@/pages/FireStats';
import GlobalSearchPage from '@/pages/GlobalSearch';
import TelegramSettingsPage from '@/pages/TelegramSettings';
import UserManagementPage from '@/pages/UserManagement';
import { TopNav, BottomNav } from '@/components/layout';
import { Toaster } from '@/components/Toast';

const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <ThemeProvider>
        <AuthProvider>
          <Outlet />
        </AuthProvider>
      </ThemeProvider>
    ),
    children: [
      { path: 'login', element: <LoginPage /> },
      {
        element: (
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        ),
        children: [
          { index: true, element: <Navigate to="/dashboard" replace /> },
          { path: 'dashboard', element: <Dashboard /> },
          { path: 'juridical-persons', element: <JuridicalPersonsPage /> },
          { path: 'juridical-persons/new', element: <InspectionCard /> },
          { path: 'juridical-persons/:id', element: <InspectionCard /> },
          { path: 'apartment-buildings', element: <ApartmentBuildingsPage /> },
          { path: 'apartment-buildings/new', element: <ApartmentBuildingCard /> },
          { path: 'apartment-buildings/:id', element: <ApartmentBuildingCard /> },
          { path: 'fires', element: <FiresPage /> },
          { path: 'fires/new', element: <FireCard /> },
          { path: 'fires/:id', element: <FireCard /> },
          { path: 'ignitions', element: <IgnitionsPage /> },
          { path: 'ignitions/new', element: <IgnitionCard /> },
          { path: 'ignitions/:id', element: <IgnitionCard /> },
          { path: 'fire-stats', element: <FireStatsPage /> },
          { path: 'inspections', element: <Navigate to="/juridical-persons" replace /> },
          { path: 'search', element: <GlobalSearchPage /> },
          {
            path: 'manager-dashboard',
            element: (
              <RequireRole allowedRoles={['head', 'admin', 'department_head']}>
                <ManagerDashboardPage />
              </RequireRole>
            ),
          },
          {
            path: 'telegram-settings',
            element: (
              <RequireRole allowedRoles={['head', 'admin']}>
                <TelegramSettingsPage />
              </RequireRole>
            ),
          },
          {
            path: 'user-management',
            element: (
              <RequireRole allowedRoles={['head', 'admin']}>
                <UserManagementPage />
              </RequireRole>
            ),
          },
        ],
      },
    ],
  },
]);

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50 text-sm text-gray-500">
        Загрузка…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function RequireRole({
  allowedRoles,
  children,
}: {
  allowedRoles: string[];
  children: React.ReactNode;
}) {
  const { profile, loading } = useAuth();
  if (loading) return null;
  if (!profile || !allowedRoles.includes(profile.role)) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-center">
        <div className="w-8 h-8 rounded bg-red-50 flex items-center justify-center mb-2">
          <span className="text-red-600">🚫</span>
        </div>
        <h2 className="text-sm font-medium text-gray-900">Доступ ограничен</h2>
        <p className="text-sm text-gray-500 mt-1">
          Недостаточно прав для просмотра этой страницы.
        </p>
      </div>
    );
  }
  return children;
}

function AppShell() {
  const location = useLocation();
  return (
    <div className="min-h-screen">
      <TopNav />
      <main className="mx-auto w-full max-w-[1440px] px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:px-8 lg:pb-12">
        <div key={location.pathname} className="page-enter">
          <Outlet />
        </div>
      </main>
      <BottomNav />
      <Toaster />
    </div>
  );
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Application render error:', error);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50 p-6">
          <div className="max-w-lg w-full rounded-xl border border-red-200 bg-white p-6 shadow-sm">
            <h1 className="text-lg font-semibold text-red-700">
              Ошибка отображения приложения
            </h1>
            <p className="mt-2 text-sm text-gray-700 break-words">
              {this.state.error.message}
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <RouterProvider router={router} />
    </AppErrorBoundary>
  );
}
