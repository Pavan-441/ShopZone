import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { ProfileMenu } from './ProfileMenu';

export function TerminalLayout() {
  const { admin } = useAuth();
  const { canAccessModule } = useSettings();
  const location = useLocation();

  const role = admin?.role || 'CASHIER';
  const isAdmin = role === 'ADMIN';

  const railLinkStyle = (active: boolean) => ({
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    gap: 4,
    padding: '8px 6px',
    borderRadius: 10,
    background: active ? '#eff6ff' : 'transparent',
    color: active ? '#2563eb' : 'var(--muted)',
    fontSize: '0.72rem',
    fontWeight: active ? 700 : 600,
    textDecoration: 'none',
    width: '100%',
  });

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '76px minmax(0, 1fr)', minHeight: '100vh', background: '#f8fafc' }}>
      <aside
        className="no-print"
        style={{
          background: '#fff',
          borderRight: '1px solid var(--border)',
          padding: '14px 8px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 14,
          position: 'sticky',
          top: 0,
          height: '100vh',
          // Keeps the profile menu above the page, and below its dialogs.
          zIndex: 30,
        }}
      >
        <img src="/assets/ShopZone Logo.png" alt="ShopZone" width={38} height={38} style={{ borderRadius: 8 }} />

        <Link to="/terminal" style={railLinkStyle(location.pathname === '/terminal')}>
          <i className="fas fa-house" style={{ fontSize: '1.05rem' }} />
          <span>Home</span>
        </Link>

        {(isAdmin || role === 'MANAGER') && (
          <Link to="/terminal/dashboard" style={railLinkStyle(location.pathname === '/terminal/dashboard')}>
            <i className="fas fa-gauge" style={{ fontSize: '1.05rem' }} />
            <span>Stats</span>
          </Link>
        )}

        {canAccessModule(role, 'pos') && (
          <Link to="/terminal/pos" style={railLinkStyle(location.pathname === '/terminal/pos')}>
            <i className="fas fa-cash-register" style={{ fontSize: '1.05rem' }} />
            <span>POS</span>
          </Link>
        )}

        {canAccessModule(role, 'analytics') && (
          <Link to="/terminal/reports" style={railLinkStyle(location.pathname === '/terminal/reports')}>
            <i className="fas fa-chart-column" style={{ fontSize: '1.05rem' }} />
            <span>Reports</span>
          </Link>
        )}

        <ProfileMenu />
      </aside>

      <main style={{ padding: '20px 24px', maxWidth: 1500, width: '100%', margin: '0 auto' }}>
        <Outlet />
      </main>
    </div>
  );
}
