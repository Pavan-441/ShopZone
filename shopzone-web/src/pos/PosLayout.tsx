import { Link, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLang, type Lang } from '../context/LanguageContext';
import { useSettings } from '../context/SettingsContext';

const LANG_OPTIONS: Array<{ code: Lang; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'te', label: 'తె' },
  { code: 'hi', label: 'हिं' },
];

export function PosLayout() {
  const { admin, logoutAdmin, clearBoundLocation } = useAuth();
  const { settings } = useSettings();
  const { lang, setLang } = useLang();
  const navigate = useNavigate();

  const isMgr = admin?.role === 'ADMIN' || admin?.role === 'MANAGER';

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      <header
        className="no-print"
        style={{
          background: 'var(--navy-900)',
          color: '#fff',
          padding: '10px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div className="row" style={{ gap: 12 }}>
          <strong style={{ fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
            <i className="fas fa-cash-register" style={{ color: 'var(--orange-500)' }} />
            {settings?.storeName || 'ShopZone'} POS
          </strong>
          <span className="badge info">{admin?.role || 'CASHIER'}</span>
          <span className="subtle" style={{ color: 'rgba(255,255,255,0.7)' }}>{admin?.email}</span>
        </div>

        <div className="row" style={{ gap: 8 }}>
          <div className="row" style={{ gap: 4 }}>
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code)}
                style={{
                  padding: '4px 8px',
                  fontSize: '0.78rem',
                  fontWeight: lang === opt.code ? 700 : 500,
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid rgba(255,255,255,0.25)',
                  background: lang === opt.code ? 'var(--orange-500)' : 'transparent',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Link
            to="/terminal"
            className="btn btn-outline btn-sm"
            style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.3)' }}
          >
            <i className="fas fa-house" /> Home
          </Link>

          {isMgr && (
            <Link
              to="/admin"
              className="btn btn-outline btn-sm"
              style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.3)' }}
            >
              <i className="fas fa-shield-halved" /> Admin Portal
            </Link>
          )}

          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ background: 'rgba(249,115,22,0.18)', color: '#fff', borderColor: 'var(--orange-500)' }}
            title="Lock terminal & switch employee via Passcode"
            onClick={() => {
              logoutAdmin();
              navigate('/pos/login');
            }}
          >
            <i className="fas fa-lock" /> Lock
          </button>

          <button
            type="button"
            className="btn btn-danger btn-sm"
            title="Sign out store location completely"
            onClick={() => {
              clearBoundLocation();
              navigate('/pos/login');
            }}
          >
            <i className="fas fa-right-from-bracket" /> Logout
          </button>
        </div>
      </header>

      <main style={{ flex: 1, padding: '20px 24px', maxWidth: 1600, width: '100%', margin: '0 auto' }}>
        <Outlet />
      </main>
    </div>
  );
}
