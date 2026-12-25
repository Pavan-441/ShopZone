import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLang, type Lang } from '../context/LanguageContext';
import { useSettings } from '../context/SettingsContext';

const LANG_OPTIONS: Array<{ code: Lang; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'te', label: 'తె' },
  { code: 'hi', label: 'हिं' },
];

export function TerminalLayout() {
  const { admin, logoutAdmin, clearBoundLocation } = useAuth();
  const { canAccessModule } = useSettings();
  const { lang, setLang } = useLang();
  const navigate = useNavigate();
  const location = useLocation();

  const role = admin?.role || 'CASHIER';
  const isAdmin = role === 'ADMIN';
  const isPosSession = admin?.portal === 'pos';
  const displayName = admin?.name || admin?.email || 'Staff';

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

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, width: '100%' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3, width: '100%' }}>
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code)}
                style={{
                  padding: '3px 4px',
                  fontSize: '0.68rem',
                  fontWeight: lang === opt.code ? 700 : 500,
                  borderRadius: 6,
                  border: '1px solid var(--border)',
                  background: lang === opt.code ? 'var(--orange-500)' : 'transparent',
                  color: lang === opt.code ? '#fff' : 'var(--muted)',
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div
            title={`${displayName} (${admin?.customRoleName || role})`}
            style={{
              width: 36,
              height: 36,
              borderRadius: '50%',
              background: '#dbeafe',
              color: '#1d4ed8',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 700,
              fontSize: '0.85rem',
            }}
          >
            {displayName.slice(0, 2).toUpperCase()}
          </div>

          <button
            type="button"
            onClick={() => {
              if (isPosSession) {
                logoutAdmin();
                navigate('/pos/login');
              } else {
                clearBoundLocation();
                navigate('/pos/login');
              }
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              padding: '8px 6px',
              borderRadius: 10,
              border: 'none',
              background: 'transparent',
              color: 'var(--text)',
              fontSize: '0.72rem',
              fontWeight: 600,
              cursor: 'pointer',
              width: '100%',
            }}
          >
            <i className={`fas ${isPosSession ? 'fa-lock' : 'fa-right-from-bracket'}`} style={{ fontSize: '1rem' }} />
            <span>{isPosSession ? 'Lock' : 'Logout'}</span>
          </button>
        </div>
      </aside>

      <main style={{ padding: '20px 24px', maxWidth: 1500, width: '100%', margin: '0 auto' }}>
        <Outlet />
      </main>
    </div>
  );
}
