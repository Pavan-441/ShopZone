import { useMemo, useState } from 'react';
import { ScreenButton } from '../components/ScreenButton';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type { StaffModuleFlags } from '../core/models';
import { TILE_COLORS } from '../core/tileColors';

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

/**
 * One tile per screen. The search box looks in both texts, so they hold the words staff call the screen by (the counter
 * is found as "billing", the khata as "ledger").
 */
const ALL_TILES: TileItem[] = [
  // Quick Actions
  {
    title: 'New POS Bill',
    subtitle: 'Walk-in or wholesale billing',
    to: '/terminal/pos',
    icon: 'fa-cash-register',
    color: TILE_COLORS.SALES,
    section: 'quick',
    module: 'pos',
  },
  {
    title: 'Credit Accounts',
    subtitle: 'Collect customer balances & ledgers',
    to: '/terminal/khata',
    icon: 'fa-book',
    color: TILE_COLORS.MONEY,
    section: 'quick',
    module: 'khata',
  },
  {
    title: 'Stock & Batches',
    subtitle: 'Inventory, adjustments & expiry',
    to: '/terminal/inventory',
    icon: 'fa-warehouse',
    color: TILE_COLORS.STOCK,
    section: 'quick',
    module: 'inventory',
  },

  // Services / Operations
  {
    title: 'Dashboard',
    subtitle: 'Revenue, alerts & copilot',
    to: '/terminal/dashboard',
    icon: 'fa-gauge',
    color: TILE_COLORS.ADMIN,
    section: 'services',
    roles: ['ADMIN', 'MANAGER'],
  },
  {
    title: 'Online Orders',
    subtitle: 'Storefront orders',
    to: '/terminal/orders',
    icon: 'fa-bag-shopping',
    color: TILE_COLORS.SALES,
    section: 'services',
    module: 'onlineStore',
  },
  {
    title: 'Returns (RMA)',
    subtitle: 'Inspect & refund',
    to: '/terminal/returns',
    icon: 'fa-rotate-left',
    color: TILE_COLORS.SALES,
    section: 'services',
    module: 'returns',
  },
  {
    title: 'Stock Purchase',
    subtitle: 'Suppliers & GRN',
    to: '/terminal/purchases',
    icon: 'fa-truck-ramp-box',
    color: TILE_COLORS.STOCK,
    section: 'services',
    module: 'purchases',
  },
  {
    title: 'Promos & GST',
    subtitle: 'Coupons & schemes',
    to: '/terminal/promos',
    icon: 'fa-percent',
    color: TILE_COLORS.MONEY,
    section: 'services',
    module: 'promos',
  },
  {
    title: 'Reports & P&L',
    subtitle: 'GST, Daybook & P&L',
    to: '/terminal/reports',
    icon: 'fa-chart-line',
    color: TILE_COLORS.MONEY,
    section: 'services',
    module: 'analytics',
  },

  // Manage
  {
    title: 'Products',
    subtitle: 'Catalog, prices & tax',
    to: '/terminal/products',
    icon: 'fa-boxes-stacked',
    color: TILE_COLORS.STOCK,
    section: 'manage',
    module: 'products',
  },
  {
    title: 'Staff & PINs',
    subtitle: 'Employees & roles',
    to: '/terminal/staff',
    icon: 'fa-user-shield',
    color: TILE_COLORS.ADMIN,
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Customers',
    subtitle: 'Shop & buyer profiles',
    to: '/terminal/customers',
    icon: 'fa-users',
    color: TILE_COLORS.ADMIN,
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Staff Activity',
    subtitle: 'Audit trail',
    to: '/terminal/audit',
    icon: 'fa-clipboard-list',
    color: TILE_COLORS.ADMIN,
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Messages',
    subtitle: 'Customer inquiries',
    to: '/terminal/messages',
    icon: 'fa-envelope',
    color: TILE_COLORS.ADMIN,
    section: 'manage',
    adminOnly: true,
  },
  {
    title: 'Store Settings',
    subtitle: 'Profile, bill & plans',
    to: '/terminal/settings',
    icon: 'fa-gear',
    color: TILE_COLORS.ADMIN,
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
  const { admin, boundLocation } = useAuth();
  const { settings, canAccessModule } = useSettings();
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
        </div>
      </div>

      {/* Quick Actions Row */}
      {quickTiles.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
          {quickTiles.map((tile) => (
            <ScreenButton key={tile.to} to={tile.to} color={tile.color} className="tile">
              <span className="tile-icon boxed"><i className={`fas ${tile.icon}`} /></span>
              <span className="tile-text">
                <span className="strong">{tile.title}</span>
                <span className="tile-note">{tile.subtitle}</span>
              </span>
            </ScreenButton>
          ))}
        </div>
      )}

      <TileGroup title="Services" tiles={visibleTiles.filter((t) => t.section === 'services')} />
      <TileGroup title="Manage" tiles={visibleTiles.filter((t) => t.section === 'manage')} />
    </div>
  );
}

function TileGroup({ title, tiles }: { title: string; tiles: TileItem[] }) {
  if (tiles.length === 0) return null;
  return (
    <section className="stack" style={{ gap: 10 }}>
      <h2 className="subtle" style={{ margin: 0, fontSize: '0.9rem', fontWeight: 600 }}>{title}</h2>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(175px, 45%), 1fr))', gap: 12 }}>
        {tiles.map((tile) => (
          <ScreenButton key={tile.to} to={tile.to} color={tile.color} className="tile stacked">
            <span className="tile-icon boxed"><i className={`fas ${tile.icon}`} /></span>
            <span className="strong">{tile.title}</span>
            <span className="tile-note">{tile.subtitle}</span>
          </ScreenButton>
        ))}
      </div>
    </section>
  );
}
