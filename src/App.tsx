import { Navigate, Route, Routes } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from './context/AuthContext';
import { AppShell } from './components/layout/AppShell';
import { ProtectedRoute } from './components/layout/ProtectedRoute';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AssistantPage } from './pages/AssistantPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { InventoryPage } from './pages/InventoryPage';
import { LoginPage } from './pages/LoginPage';
import { PosPage } from './pages/PosPage';
import { SettingsPage } from './pages/SettingsPage';

function OwnerSettingsRoute() {
  const { user } = useAuth();
  if (user?.role !== 'owner') return <Navigate to="/pos" replace />;
  return <SettingsPage />;
}

/** Cashiers have no admin surfaces at all; send them back to the till. */
function AdminAreaRoute({ children }: { children: ReactNode }) {
  const { isAdminRole } = useAuth();
  if (!isAdminRole) return <Navigate to="/pos" replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<Navigate to="/pos" replace />} />
          <Route path="/pos" element={<PosPage />} />
          <Route
            path="/inventory"
            element={
              <AdminAreaRoute>
                <InventoryPage />
              </AdminAreaRoute>
            }
          />
          <Route
            path="/expenses"
            element={
              <AdminAreaRoute>
                <ExpensesPage />
              </AdminAreaRoute>
            }
          />
          <Route
            path="/analytics"
            element={
              <AdminAreaRoute>
                <AnalyticsPage />
              </AdminAreaRoute>
            }
          />
          <Route
            path="/assistant"
            element={
              <AdminAreaRoute>
                <AssistantPage />
              </AdminAreaRoute>
            }
          />
          <Route path="/settings" element={<OwnerSettingsRoute />} />
          <Route path="*" element={<Navigate to="/pos" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
