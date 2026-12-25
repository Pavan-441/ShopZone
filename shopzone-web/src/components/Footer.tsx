import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { getStorefrontUrl } from '../core/storefrontUrl';

export function Footer() {
  const { boundLocation } = useAuth();
  const storefrontUrl = getStorefrontUrl(boundLocation?.storeName);
  const year = new Date().getFullYear();

  return (
    <footer className="sz-footer no-print">
      <div className="sz-footer-main">
        <div className="container sz-footer-cols">
          <div className="sz-footer-col">
            <Link to="/pos/login" className="sz-footer-brand">
              <img src="/assets/ShopZone Logo.png" alt="" width={34} height={34} style={{ borderRadius: 6, background: '#fff', padding: 2 }} />
              <span>Shop<b>Zone</b></span>
            </Link>
            <p style={{ color: '#aab4cc', lineHeight: 1.6, maxWidth: 320 }}>
              Operations &amp; Staff Portal for Store Admin, POS Counter, Warehouse, and Multi-Tenant Management.
            </p>
          </div>
          <div className="sz-footer-col">
            <h4>Portals</h4>
            <Link to="/pos/login">POS Terminal</Link>
          </div>
          <div className="sz-footer-col">
            <h4>Operations</h4>
            <Link to="/terminal/dashboard">Dashboard</Link>
            <Link to="/terminal/pos">POS Terminal</Link>
            <Link to="/terminal/inventory">Inventory</Link>
            <Link to="/terminal/orders">Orders</Link>
          </div>
          <div className="sz-footer-col">
            <h4>Management</h4>
            <Link to="/terminal/products">Products</Link>
            <Link to="/terminal/staff">Staff</Link>
            <Link to="/terminal/reports">Reports</Link>
            <Link to="/terminal/settings">Settings</Link>
          </div>
          <div className="sz-footer-col">
            <h4>Customer Store</h4>
            <a href={storefrontUrl} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--orange-500)' }}>
              Online Storefront <i className="fas fa-arrow-up-right-from-square" style={{ fontSize: '0.72rem', marginLeft: 4 }} />
            </a>
          </div>
        </div>
      </div>

      <div className="sz-footer-bottom">
        <div className="container spread wrap">
          <span>© {year} ShopZone. Operations &amp; Staff Portal.</span>
          <span className="sz-pay" aria-label="Portal modules">
            <span className="sz-pill">Store Admin</span>
            <span className="sz-pill">POS Counter</span>
            <span className="sz-pill">Warehouse</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
