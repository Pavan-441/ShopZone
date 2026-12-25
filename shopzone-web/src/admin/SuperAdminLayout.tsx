import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function SuperAdminLayout() {
  const { admin, logoutAdmin } = useAuth();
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
        <div style={{ fontWeight: 800, fontSize: '1.1rem', padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.1)', marginBottom: 4 }}>
          <i className="fas fa-crown" style={{ color: 'var(--orange-500)', marginRight: 8 }} />
          Super Admin
        </div>

        <NavLink to="/super-admin" end style={navStyle}>
          <i className="fas fa-gauge" /> Platform Overview
        </NavLink>
        <NavLink to="/super-admin/tenants" style={navStyle}>
          <i className="fas fa-building" /> SaaS Tenants
        </NavLink>
        <NavLink to="/super-admin/plans" style={navStyle}>
          <i className="fas fa-tags" /> Plans &amp; Pricing
        </NavLink>
        <NavLink to="/super-admin/audit" style={navStyle}>
          <i className="fas fa-clipboard-list" /> Platform Activity
        </NavLink>
        <NavLink to="/super-admin/messages" style={navStyle}>
          <i className="fas fa-envelope" /> Platform Inquiries
        </NavLink>

        <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.1)' }} className="stack">
          <div className="subtle" style={{ color: 'rgba(255,255,255,0.65)', padding: '0 8px' }}>{admin?.email}</div>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              logoutAdmin();
              navigate('/super-admin/login');
            }}
          >
            <i className="fas fa-right-from-bracket" /> Logout
          </button>
        </div>
      </aside>

      <main style={{ padding: 24, background: 'var(--bg)' }}>
        <Outlet />
      </main>
    </div>
  );
}
