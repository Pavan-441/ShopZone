import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { getStorefrontUrl } from '../core/storefrontUrl';
import type { StaffModuleFlags } from '../core/models';

interface TileItem {
  title: string;
  subtitle: string;
  to: string;
  icon: string;
  color: string;
  section: 'quick' | 'services' | 'manage';
  module?: keyof StaffModuleFlags;
  adminOnly?: boolean;
  roles?: string[];
}

const ALL_TILES: TileItem[] = [
  // Quick Actions
  {
    title: 'New POS Bill',
    subtitle: 'Ring up walk-in or wholesale sale',
    to: '/terminal/pos',
    icon: 'fa-cash-register',
    color: '#2563eb',
    section: 'quick',
    module: 'pos',
  },
  {
    title: 'Credit Accounts',
    subtitle: 'Collect customer balance & ledgers',
    to: '/terminal/khata',
    icon: 'fa-book',
    color: '#16a34a',
    section: 'quick',
    module: 'khata',
  },
  {
    title: 'Stock & Batches',
    subtitle: 'Check inventory & expiry batches',
    to: '/terminal/inventory',
    icon: 'fa-warehouse',
    color: '#ea580c',
    section: 'quick',
    module: 'inventory',
  },

  // Services / Operations
  {
    title: 'Dashboard',
    subtitle: 'Revenue, alerts & copilot',
    to: '/terminal/dashboard',
    icon: 'fa-gauge',
    color: '#0f172a',
    section: 'services',
    roles: ['ADMIN', 'MANAGER'],
  },
  {
    title: 'POS Billing',
    subtitle: 'Counter terminal',
    to: '/terminal/pos',
    icon: 'fa-cash-register',
    color: '#2563eb',
    section: 'services',
    module: 'pos',
  },
  {
    title: 'Online Orders',
    subtitle: 'Storefront orders',
    to: '/terminal/orders',
    icon: 'fa-bag-shopping',
    color: '#0284c7',
    section: 'services',
    module: 'onlineStore',
  },
  {
    title: 'Credit Ledger',
    subtitle: 'Customer balances',
    to: '/terminal/khata',
    icon: 'fa-wallet',
    color: '#16a34a',
    section: 'services',
    module: 'khata',
  },
  {
    title: 'Returns (RMA)',
    subtitle: 'Inspect & refund',
    to: '/terminal/returns',
    icon: 'fa-rotate-left',
    color: '#dc2626',
    section: 'services',
    module: 'returns',
  },
  {
    title: 'Stock Purchase',
    subtitle: 'Suppliers & GRN',
    to: '/terminal/purchases',
    icon: 'fa-truck-ramp-box',
    color: '#7c3aed',
    section: 'services',
    module: 'purchases',
  },
  {
    title: 'Promos & GST',
    subtitle: 'Coupons & schemes',
    to: '/terminal/promos',
    icon: 'fa-percent',
    color: '#db2777',
    section: 'services',
    module: 'promos',
  },
  {
    title: 'Reports & P&L',
    subtitle: 'GST, Daybook & P&L',
    to: '/terminal/reports',
    icon: 'fa-chart-line',
    color: '#0d9488',
    section: 'services',
    module: 'analytics',
  },

  // Manage
  {
    title: 'Products',
    subtitle: 'Catalog, prices & tax',
    to: '/terminal/products',
    icon: 'fa-boxes-stacked',
    color: '#d97706',
    section: 'manage',
    module: 'products',
  },
  {
    title: 'Stock & Batches',
    subtitle: 'Adjustments & expiry',
    to: '/terminal/inventory',
    icon: 'fa-warehouse',
    color: '#ea580c',
    section: 'manage',
    module: 'inventory',
  },
  {
    title: 'Staff & PINs',
    subtitle: 'Employees & roles',
    to: '/terminal/staff',
    icon: 'fa-user-shield',
    color: '#2563eb',
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Customers',
    subtitle: 'Shop & buyer profiles',
    to: '/terminal/customers',
    icon: 'fa-users',
    color: '#0891b2',
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Staff Activity',
    subtitle: 'Audit trail',
    to: '/terminal/audit',
    icon: 'fa-clipboard-list',
    color: '#4f46e5',
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Messages',
    subtitle: 'Customer inquiries',
    to: '/terminal/messages',
    icon: 'fa-envelope',
    color: '#0ea5e9',
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Store Settings',
    subtitle: 'Profile, bill & plans',
    to: '/terminal/settings',
    icon: 'fa-gear',
    color: '#475569',
    section: 'manage',
    adminOnly: true,
  },
];

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

export function TerminalHomePage() {
  const { admin, boundLocation, logoutAdmin, clearBoundLocation } = useAuth();
  const { settings, canAccessModule } = useSettings();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');

  const role = admin?.role || 'CASHIER';
  const isAdmin = role === 'ADMIN';
  const displayName = admin?.name || admin?.email || 'Staff';
  const locationLabel = boundLocation?.storeName || settings?.storeName || `Store #${admin?.storeId ?? 1}`;
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });

  const visibleTiles = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_TILES.filter((tile) => {
      if (tile.adminOnly && !isAdmin) return false;
      if (tile.roles && !tile.roles.includes(role)) return false;
      if (tile.module && !canAccessModule(role, tile.module)) return false;
      if (!q) return true;
      return tile.title.toLowerCase().includes(q) || tile.subtitle.toLowerCase().includes(q);
    });
  }, [role, isAdmin, canAccessModule, search]);

  const quickTiles = visibleTiles.filter((t) => t.section === 'quick');
  const serviceTiles = visibleTiles.filter((t) => t.section === 'services');
  const manageTiles = visibleTiles.filter((t) => t.section === 'manage');

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="spread wrap" style={{ gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: '1.65rem' }}>
            {getGreeting()}, {displayName}
          </h1>
          <div className="row wrap subtle" style={{ gap: 8, marginTop: 4, alignItems: 'center' }}>
            <span>{todayLabel} · <strong>{locationLabel}</strong></span>
            <span className="badge success">{admin?.customRoleName || role}</span>
          </div>
        </div>

        <div className="row wrap" style={{ gap: 10, alignItems: 'center' }}>
          <input
            className="input"
            style={{ minWidth: 260, background: '#fff' }}
            placeholder="Find a screen, like Billing or Stock..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {isAdmin && (
            <a
              href={getStorefrontUrl(settings?.storeName || boundLocation?.storeName)}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-outline"
              style={{ textDecoration: 'none' }}
            >
              <i className="fas fa-bag-shopping" /> View Storefront
            </a>
          )}
          {admin?.portal === 'pos' ? (
            <>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => {
                  logoutAdmin();
                  navigate('/pos/login');
                }}
              >
                <i className="fas fa-lock" /> Lock
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => {
                  clearBoundLocation();
                  navigate('/pos/login');
                }}
              >
                Sign Out Location
              </button>
            </>
          ) : (
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                clearBoundLocation();
                navigate('/pos/login');
              }}
            >
              <i className="fas fa-right-from-bracket" /> Logout
            </button>
          )}
        </div>
      </div>

      {/* Quick Actions Row */}
      {quickTiles.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
          {quickTiles.map((tile) => (
            <Link
              key={tile.to + tile.title}
              to={tile.to}
              className="card card-pad row"
              style={{ gap: 14, alignItems: 'center', textDecoration: 'none', color: 'var(--text)' }}
            >
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: 10,
                  background: `${tile.color}15`,
                  color: tile.color,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.15rem',
                  flexShrink: 0,
                }}
              >
                <i className={`fas ${tile.icon}`} />
              </div>
              <div>
                <div className="strong">{tile.title}</div>
                <div className="subtle" style={{ fontSize: '0.82rem' }}>{tile.subtitle}</div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {/* Services / Operations Grid */}
      {serviceTiles.length > 0 && (
        <section className="stack" style={{ gap: 10 }}>
          <div className="subtle" style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.08em' }}>
            SERVICES
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 12 }}>
            {serviceTiles.map((tile) => (
              <Link
                key={tile.to + tile.title}
                to={tile.to}
                className="card card-pad stack"
                style={{
                  gap: 8,
                  alignItems: 'center',
                  textAlign: 'center',
                  padding: '18px 14px',
                  textDecoration: 'none',
                  color: 'var(--text)',
                }}
              >
                <i className={`fas ${tile.icon}`} style={{ fontSize: '1.45rem', color: tile.color }} />
                <div className="strong" style={{ fontSize: '0.94rem' }}>{tile.title}</div>
                <div className="subtle" style={{ fontSize: '0.78rem' }}>{tile.subtitle}</div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Manage Grid */}
      {manageTiles.length > 0 && (
        <section className="stack" style={{ gap: 10 }}>
          <div className="subtle" style={{ fontSize: '0.78rem', fontWeight: 700, letterSpacing: '0.08em' }}>
            MANAGE
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 12 }}>
            {manageTiles.map((tile) => (
              <Link
                key={tile.to + tile.title}
                to={tile.to}
                className="card card-pad stack"
                style={{
                  gap: 8,
                  alignItems: 'center',
                  textAlign: 'center',
                  padding: '18px 14px',
                  textDecoration: 'none',
                  color: 'var(--text)',
                }}
              >
                <i className={`fas ${tile.icon}`} style={{ fontSize: '1.45rem', color: tile.color }} />
                <div className="strong" style={{ fontSize: '0.94rem' }}>{tile.title}</div>
                <div className="subtle" style={{ fontSize: '0.78rem' }}>{tile.subtitle}</div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
