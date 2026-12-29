import { useQuery } from '@tanstack/react-query';
import { Navigate, Route, Routes } from 'react-router-dom';
import { getCurrentUser } from '../api/auth';
import AdminLayout from './AdminLayout';
import AdminLogin from './AdminLogin';
import {
  Card,
  ErrorState,
  LoadingState,
  SecondaryButton,
} from './components/AdminUi';
import AppointmentsPage from './pages/AppointmentsPage';
import AvailabilityPage from './pages/AvailabilityPage';
import ContactSettingsPage from './pages/ContactSettingsPage';
import DashboardPage from './pages/DashboardPage';
import HolidaysPage from './pages/HolidaysPage';
import { useAdminAuth } from './useAdminAuth';

function AccessDenied({
  email,
  onSignOut,
}: {
  email: string;
  onSignOut: () => void;
}) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6">
      <Card className="w-full max-w-md flex flex-col gap-4 text-center items-center">
        <span className="material-symbols-outlined text-[40px] text-error">
          lock
        </span>
        <h1 className="font-headline-md text-headline-md text-on-surface">
          Acceso restringido
        </h1>
        <p className="text-sm text-on-surface-variant">
          La cuenta <strong>{email}</strong> no tiene rol de administración en
          la base de datos.
        </p>
        <button
          type="button"
          className="border border-outline-variant/60 text-on-surface font-label-md text-label-md px-4 py-2 rounded hover:bg-surface-container transition-colors"
          onClick={onSignOut}
        >
          Cerrar sesión
        </button>
      </Card>
    </div>
  );
}

function RoleValidationError({
  onRetry,
  onSignOut,
}: {
  onRetry: () => void;
  onSignOut: () => void;
}) {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-6">
      <Card className="w-full max-w-md flex flex-col gap-4">
        <ErrorState
          message="No fue posible validar tu rol de administración con el backend."
          onRetry={onRetry}
        />
        <SecondaryButton onClick={onSignOut}>
          Cerrar sesión
        </SecondaryButton>
      </Card>
    </div>
  );
}

export default function AdminApp() {
  const auth = useAdminAuth();
  const roleQuery = useQuery({
    queryKey: ['auth-me', auth.session?.user.id ?? 'anonymous'],
    queryFn: ({ signal }) => getCurrentUser(signal),
    enabled: Boolean(auth.session),
    retry: false,
  });

  if (auth.loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="w-full max-w-md">
          <LoadingState label="Cargando sesión de administración…" />
        </div>
      </div>
    );
  }

  if (!auth.session) {
    return (
      <AdminLogin
        configured={auth.configured}
        onSendMagicLink={auth.sendMagicLink}
      />
    );
  }

  if (roleQuery.isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-6">
        <div className="w-full max-w-md">
          <LoadingState label="Validando rol de administración…" />
        </div>
      </div>
    );
  }

  if (roleQuery.isError) {
    return (
      <RoleValidationError
        onRetry={() => void roleQuery.refetch()}
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  if (roleQuery.data?.role !== 'ADMIN') {
    return (
      <AccessDenied
        email={roleQuery.data?.email ?? auth.user?.email ?? 'sin correo'}
        onSignOut={() => void auth.signOut()}
      />
    );
  }

  return (
    <Routes>
      <Route
        element={
          <AdminLayout
            email={roleQuery.data.email ?? auth.user?.email ?? ''}
            onSignOut={() => void auth.signOut()}
          />
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="citas" element={<AppointmentsPage />} />
        <Route path="disponibilidad" element={<AvailabilityPage />} />
        <Route path="feriados" element={<HolidaysPage />} />
        <Route path="contacto" element={<ContactSettingsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Route>
    </Routes>
  );
}
