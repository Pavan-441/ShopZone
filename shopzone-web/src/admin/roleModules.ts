import type { FeatureFlags } from '../core/models';
import type { PermissionModule } from '../core/roleOperations';

const MODULES: ReadonlyArray<{ key: PermissionModule; label: string }> = [
  { key: 'pos', label: 'POS Billing' },
  { key: 'products', label: 'Products' },
  { key: 'inventory', label: 'Stock & Batches' },
  { key: 'onlineStore', label: 'Online Orders' },
  { key: 'khata', label: 'Credit Account' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'returns', label: 'Returns' },
  { key: 'promos', label: 'Promos' },
  { key: 'analytics', label: 'Reports & P&L' },
];

/** The modules a role can open in this store: products and stock are in every plan, the rest when switched on. */
export const storeModules = (flags: FeatureFlags) =>
  MODULES.filter((m) => m.key === 'products' || m.key === 'inventory' || flags[m.key]);
