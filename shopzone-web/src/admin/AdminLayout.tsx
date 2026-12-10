import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLang, type Lang } from '../context/LanguageContext';
import { useSettings } from '../context/SettingsContext';

const LANG_OPTIONS: Array<{ code: Lang; label: string }> = [
  { code: 'en', label: 'EN' },
  { code: 'te', label: 'తె' },
  { code: 'hi', label: 'हिं' },
];

export function AdminLayout() {
  const { admin, logoutAdmin } = useAuth();
  const { canAccessModule } = useSettings();
  const { lang, setLang, t } = useLang();
  const navigate = useNavigate();

  const navStyle = ({ isActive }: { isActive: boolean }) => ({
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 14px',
    borderRadius: 'var(--radius-sm)',
    color: isActive ? '#fff' : 'rgba(255,255,255,0.8)',
    background: isActive ? 'var(--navy-700)' : 'transparent',
    fontWeight: isActive ? 600 : 500,
    textDecoration: 'none',
  });

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '240px minmax(0, 1fr)', minHeight: '100vh' }}>
      <aside style={{ background: 'var(--navy-900)', color: '#fff', padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ fontWeight: 800, fontSize: '1.15rem', padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.1)', marginBottom: 4 }}>
          <i className="fas fa-shield-halved" style={{ color: 'var(--orange-500)', marginRight: 8 }} />
          ShopZone Admin
        </div>
        <div style={{ display: 'flex', gap: 4, padding: '0 8px 8px' }}>
          {LANG_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              onClick={() => setLang(opt.code)}
              style={{
                flex: 1,
                padding: '4px 6px',
                fontSize: '0.78rem',
                fontWeight: lang === opt.code ? 700 : 500,
                borderRadius: 'var(--radius-sm)',
                border: '1px solid rgba(255,255,255,0.2)',
                background: lang === opt.code ? 'var(--orange-500)' : 'transparent',
                color: '#fff',
                cursor: 'pointer',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {(() => {
          const role = admin?.role || 'ADMIN';
          const isAdmin = role === 'ADMIN';
          const isMgr = role === 'ADMIN' || role === 'MANAGER';
          return (
            <>
              {isMgr && <NavLink to="/admin" end style={navStyle}><i className="fas fa-gauge" /> {t('nav.dashboard')}</NavLink>}
              {canAccessModule(role, 'pos') && (
                <NavLink to="/pos" style={navStyle}><i className="fas fa-cash-register" /> {t('nav.pos')}</NavLink>
              )}
              {isMgr && canAccessModule(role, 'onlineStore') && (
                <NavLink to="/admin/orders" style={navStyle}><i className="fas fa-receipt" /> {t('nav.orders')}</NavLink>
              )}
              {canAccessModule(role, 'products') && (
                <NavLink to="/admin/products" style={navStyle}><i className="fas fa-boxes-stacked" /> {t('nav.products')}</NavLink>
              )}
              {canAccessModule(role, 'inventory') && (
                <NavLink to="/admin/inventory" style={navStyle}><i className="fas fa-warehouse" /> {t('nav.inventory')}</NavLink>
              )}
              {canAccessModule(role, 'purchases') && (
                <NavLink to="/admin/purchases" style={navStyle}><i className="fas fa-truck-ramp-box" /> {t('nav.purchases')}</NavLink>
              )}
              {canAccessModule(role, 'promos') && (
                <NavLink to="/admin/promos" style={navStyle}><i className="fas fa-percent" /> {t('nav.promos')}</NavLink>
              )}
              {canAccessModule(role, 'returns') && (
                <NavLink to="/admin/returns" style={navStyle}><i className="fas fa-rotate-left" /> {t('nav.returns')}</NavLink>
              )}
              {canAccessModule(role, 'khata') && (
                <NavLink to="/admin/khata" style={navStyle}><i className="fas fa-book" /> {t('nav.khata')}</NavLink>
              )}
              {canAccessModule(role, 'analytics') && (
                <NavLink to="/admin/reports" style={navStyle}><i className="fas fa-chart-line" /> {t('nav.reports')}</NavLink>
              )}
              {isMgr && <NavLink to="/admin/audit" style={navStyle}><i className="fas fa-clipboard-list" /> {t('nav.audit')}</NavLink>}
              {isMgr && <NavLink to="/admin/staff" style={navStyle}><i className="fas fa-user-shield" /> {t('nav.staff')}</NavLink>}
              {isMgr && <NavLink to="/admin/customers" style={navStyle}><i className="fas fa-users" /> {t('nav.customers')}</NavLink>}
              {isMgr && <NavLink to="/admin/messages" style={navStyle}><i className="fas fa-envelope" /> {t('nav.messages')}</NavLink>}
              {isMgr && <NavLink to="/admin/settings" style={navStyle}><i className="fas fa-gear" /> {t('nav.settings')}</NavLink>}
              {isAdmin && (admin?.storeId ?? 1) === 1 && (
                <NavLink to="/admin/tenants" style={navStyle}><i className="fas fa-building" /> SaaS Tenants</NavLink>
              )}
            </>
          );
        })()}

        <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.1)' }} className="stack">
          <div className="subtle" style={{ color: 'rgba(255,255,255,0.65)', padding: '0 8px' }}>{admin?.email}</div>
          <Link to="/" className="btn btn-outline btn-sm" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.25)' }}>
            {t('nav.storefront')}
          </Link>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              logoutAdmin();
              navigate('/admin/login');
            }}
          >
            {t('nav.logout')}
          </button>
        </div>
      </aside>

      <main style={{ padding: 24, background: 'var(--bg)' }}>
        <Outlet />
      </main>
    </div>
  );
}
