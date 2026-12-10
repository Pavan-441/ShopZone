import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { StaffModuleFlags } from '../core/models';

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isLoggedIn } = useAuth();
  const location = useLocation();
  if (!isLoggedIn) {
    return <Navigate to={`/login?returnUrl=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return <>{children}</>;
}

export function RequireGuest({ children }: { children: React.ReactNode }) {
  const { isLoggedIn } = useAuth();
  if (isLoggedIn) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { isAdmin } = useAuth();
  if (!isAdmin) {
    return <Navigate to="/admin/login" replace />;
  }
  return <>{children}</>;
}

export function RequireRole({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { admin } = useAuth();
  if (!admin) return <Navigate to="/admin/login" replace />;
  if (!roles.includes(admin.role)) {
    if (admin.role === 'CASHIER') return <Navigate to="/pos" replace />;
    if (admin.role === 'WAREHOUSE') return <Navigate to="/admin/inventory" replace />;
    return <Navigate to="/admin" replace />;
  }
  return <>{children}</>;
}

export function RequireSuperAdmin({ children }: { children: React.ReactNode }) {
  const { admin } = useAuth();
  if (!admin) return <Navigate to="/super-admin/login" replace />;
  if (admin.role !== 'ADMIN' || (admin.storeId ?? 1) !== 1) {
    return <Navigate to="/admin" replace />;
  }
  return <>{children}</>;
}

export function RequireModule({
  module,
  children,
}: {
  module: keyof StaffModuleFlags;
  children: React.ReactNode;
}) {
  const { admin } = useAuth();
  const { canAccessModule } = useSettings();
  if (!admin) return <Navigate to="/admin/login" replace />;
  if (!canAccessModule(admin.role, module)) {
    return (
      <div className="card" style={{ maxWidth: 520, margin: '40px auto', padding: 24 }}>
        <h2 style={{ marginBottom: 8 }}>Module Access Restricted</h2>
        <p className="subtle">
          You do not have permission to access the <strong>{module}</strong> module, or it is disabled on your store&apos;s plan.
        </p>
      </div>
    );
  }
  return <>{children}</>;
}
