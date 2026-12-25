import { Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { safeReturnUrl, useStorePath } from '../core/storefront';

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
  const [params] = useSearchParams();
  const pLink = useStorePath();
  if (isLoggedIn) {
    // This also runs the moment someone signs in, before the login page can move on itself, so it has to send them back to
    // the page they came from (the checkout, their orders) and not just to the home page.
    return <Navigate to={safeReturnUrl(params.get('returnUrl'), pLink('/'))} replace />;
  }
  return <>{children}</>;
}
