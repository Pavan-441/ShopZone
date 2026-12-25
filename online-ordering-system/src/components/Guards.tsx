import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useStorePath } from '../core/storefront';

export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { isLoggedIn } = useAuth();
  const location = useLocation();
  const pLink = useStorePath();
  if (!isLoggedIn) {
    return <Navigate to={`${pLink('/login')}?returnUrl=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return <>{children}</>;
}

export function RequireGuest({ children }: { children: React.ReactNode }) {
  const { isLoggedIn } = useAuth();
  const pLink = useStorePath();
  if (isLoggedIn) {
    return <Navigate to={pLink('/')} replace />;
  }
  return <>{children}</>;
}
