import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';

const PORTAL_LINKS = [
  { to: '/pos/login', label: 'POS Terminal', icon: 'fa-cash-register' },
];

export function Header() {
  const { user, isLoggedIn, logout } = useAuth();
  const { storefrontUrl } = useSettings();
  const location = useLocation();

  const [menuOpen, setMenuOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    setDrawerOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  return (
    <header ref={headerRef} className="sz-header no-print">
      <div className="sz-topbar">
        <div className="container sz-bar">
          <button type="button" className="sz-hamburger" onClick={() => setDrawerOpen(true)} aria-label="Open menu">
            <i className="fas fa-bars" />
          </button>

          <Link to="/pos/login" className="sz-brand" aria-label="ShopZone Portal">
            <img src="/assets/ShopZone Logo.png" alt="ShopZone" width={40} height={40} />
            <span>
              Shop<b>Zone</b>
            </span>
          </Link>

          <span style={{ flex: 1 }} />

          <nav className="sz-actions" aria-label="Portal actions">
            {storefrontUrl && (
              <a
                href={storefrontUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sz-action"
                aria-label="Online Storefront"
              >
                <i className="fas fa-bag-shopping" />
                <span className="label">Online Storefront</span>
              </a>
            )}

            {isLoggedIn ? (
              <div className="sz-account">
                <button type="button" className="sz-action" onClick={() => setMenuOpen((o) => !o)}>
                  <i className="far fa-circle-user" />
                  <span className="label">
                    Hi, {user?.name.split(' ')[0]} <i className="fas fa-chevron-down" style={{ fontSize: '0.65rem' }} />
                  </span>
                </button>
                {menuOpen && (
                  <div className="sz-menu card" role="menu">
                    <div className="sz-menu-head">
                      <strong>{user?.name}</strong>
                      <span className="subtle">{user?.email}</span>
                    </div>
                    <Link to="/terminal"><i className="fas fa-gauge" /> Terminal Home</Link>
                    <Link to="/terminal/pos"><i className="fas fa-cash-register" /> POS Counter</Link>
                    <button type="button" onClick={logout}>
                      <i className="fas fa-arrow-right-from-bracket" /> Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/pos/login" className="sz-login-btn">
                Login
              </Link>
            )}
          </nav>
        </div>
      </div>

      <nav className="sz-catbar" aria-label="Portal navigation">
        <div className="container sz-cats">
          {PORTAL_LINKS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={location.pathname === item.to ? 'active' : ''}
            >
              {item.label}
            </Link>
          ))}
          <span className="sz-cat-spacer" />
          {storefrontUrl && (
            <a
              href={storefrontUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="sz-aux"
            >
              Online Storefront <i className="fas fa-arrow-up-right-from-square" style={{ fontSize: '0.72rem', marginLeft: 4 }} />
            </a>
          )}
        </div>
      </nav>

      {drawerOpen && (
        <div className="backdrop drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <aside className="drawer" onClick={(e) => e.stopPropagation()} aria-label="Menu">
            <div className="drawer-head">
              <i className="far fa-circle-user" />
              {isLoggedIn ? <span>Hello, {user?.name.split(' ')[0]}</span> : <Link to="/pos/login">Portal Login</Link>}
              <button type="button" className="close" onClick={() => setDrawerOpen(false)} aria-label="Close menu">
                <i className="fas fa-xmark" />
              </button>
            </div>
            <div className="drawer-section">
              <h4>Portals</h4>
              {PORTAL_LINKS.map((item) => (
                <Link key={item.to} to={item.to}>
                  <i className={`fas ${item.icon}`} /> {item.label}
                </Link>
              ))}
            </div>
            {storefrontUrl && (
              <div className="drawer-section">
                <h4>Customer Store</h4>
                <a href={storefrontUrl} target="_blank" rel="noopener noreferrer">
                  <i className="fas fa-bag-shopping" /> Online Storefront
                </a>
              </div>
            )}
            {isLoggedIn && (
              <div className="drawer-section">
                <h4>Session</h4>
                <Link to="/terminal"><i className="fas fa-gauge" /> Admin Dashboard</Link>
                <button type="button" onClick={logout}>
                  <i className="fas fa-arrow-right-from-bracket" /> Logout
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </header>
  );
}
