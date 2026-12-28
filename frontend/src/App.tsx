import { createBrowserRouter, RouterProvider, Outlet } from 'react-router-dom';
import React from 'react';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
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
import InspectionsPage from '@/pages/Inspections';
import ManagerDashboardPage from '@/pages/ManagerDashboard';
import TelegramSettingsPage from '@/pages/TelegramSettings';
import UserManagementPage from '@/pages/UserManagement';
import { Sidebar, Navbar } from '@/components/layout';

const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <AuthProvider>
        <AppShell />
      </AuthProvider>
    ),
    children: [
      { index: true, element: <Dashboard /> },
      { path: 'login', element: <LoginPage /> },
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
      { path: 'inspections', element: <InspectionsPage /> },
      {
        path: 'manager-dashboard',
        element: (
          <RequireRole allowedRoles={['head', 'admin']}>
            <ManagerDashboardPage />
          </RequireRole>
        ),
      },
      {
        path: 'telegram-settings',
        element: <TelegramSettingsPage />,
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
]);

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
          Эта страница доступна только руководителям и администраторам.
        </p>
      </div>
    );
  }
  return children;
}

function AppShell() {
  return (
    <div className="flex h-screen bg-gray-50">
      <Sidebar />
      <div className="flex-1 flex flex-col overflow-hidden">
        <Navbar user={{ email: 'user@example.com' }} />
        <main className="flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return <RouterProvider router={router} />;
}
