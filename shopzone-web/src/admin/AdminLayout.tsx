import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function AdminLayout() {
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
        <div style={{ fontWeight: 800, fontSize: '1.15rem', padding: '8px 12px', borderBottom: '1px solid rgba(255,255,255,0.1)', marginBottom: 8 }}>
          <i className="fas fa-shield-halved" style={{ color: 'var(--orange-500)', marginRight: 8 }} />
          ShopZone Admin
        </div>
        <NavLink to="/admin" end style={navStyle}><i className="fas fa-gauge" /> Dashboard</NavLink>
        <NavLink to="/admin/orders" style={navStyle}><i className="fas fa-receipt" /> Orders</NavLink>
        <NavLink to="/admin/products" style={navStyle}><i className="fas fa-boxes-stacked" /> Products</NavLink>
        <NavLink to="/admin/inventory" style={navStyle}><i className="fas fa-warehouse" /> Inventory</NavLink>
        <NavLink to="/admin/purchases" style={navStyle}><i className="fas fa-truck-ramp-box" /> Purchases</NavLink>
        <NavLink to="/admin/promos" style={navStyle}><i className="fas fa-percent" /> Promos &amp; GST</NavLink>
        <NavLink to="/admin/customers" style={navStyle}><i className="fas fa-users" /> Customers</NavLink>
        <NavLink to="/admin/messages" style={navStyle}><i className="fas fa-envelope" /> Messages</NavLink>

        <div style={{ marginTop: 'auto', paddingTop: 16, borderTop: '1px solid rgba(255,255,255,0.1)' }} className="stack">
          <div className="subtle" style={{ color: 'rgba(255,255,255,0.65)', padding: '0 8px' }}>{admin?.email}</div>
          <Link to="/" className="btn btn-outline btn-sm" style={{ background: 'transparent', color: '#fff', borderColor: 'rgba(255,255,255,0.25)' }}>
            View Storefront
          </Link>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => {
              logoutAdmin();
              navigate('/admin/login');
            }}
          >
            Logout
          </button>
        </div>
      </aside>

      <main style={{ padding: 24, background: 'var(--bg)' }}>
        <Outlet />
      </main>
    </div>
  );
}
