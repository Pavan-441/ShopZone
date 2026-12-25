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
  const { admin, isAdmin } = useAuth();
  if (!isAdmin) {
    return <Navigate to="/pos/login" replace />;
  }
  if (admin?.portal === 'super-admin') {
    return <Navigate to="/super-admin/tenants" replace />;
  }
  return <>{children}</>;
}

export function RequireRole({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const { admin } = useAuth();
  if (!admin) return <Navigate to="/pos/login" replace />;
  if (!roles.includes(admin.role)) {
    return <Navigate to="/terminal" replace />;
  }
  return <>{children}</>;
}

export function RequireSuperAdmin({ children }: { children: React.ReactNode }) {
  const { admin } = useAuth();
  if (!admin || admin.portal !== 'super-admin' || admin.role !== 'ADMIN' || (admin.storeId ?? 1) !== 1) {
    return <Navigate to="/super-admin/login" replace />;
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
  const { canAccessModule, flagsReady } = useSettings();
  if (!admin) return <Navigate to="/pos/login" replace />;
  if (!flagsReady) return <div className="skeleton" style={{ height: 240 }} />;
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
