import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../core/api';
import type {
  FeatureFlags,
  RolePermissions,
  StaffModuleFlags,
  StaffRoleKey,
  StoreSettings,
} from '../core/models';
import { UNNAMED_STORE } from '../core/storeBrand';
import { useAuth } from './AuthContext';

const DEFAULT_FLAGS: FeatureFlags = {
  pos: true,
  onlineStore: true,
  b2bMode: true,
  khata: true,
  purchases: true,
  returns: true,
  promos: true,
  analytics: true,
};

export const DEFAULT_ROLE_PERMISSIONS: RolePermissions = {
  MANAGER: { ...DEFAULT_FLAGS, products: true, inventory: true },
  CASHIER: {
    pos: true,
    onlineStore: false,
    b2bMode: true,
    khata: true,
    purchases: false,
    returns: false,
    promos: false,
    analytics: false,
    products: false,
    inventory: false,
  },
  WAREHOUSE: {
    pos: false,
    onlineStore: false,
    b2bMode: false,
    khata: false,
    purchases: true,
    returns: true,
    promos: false,
    analytics: false,
    products: true,
    inventory: true,
  },
};

interface SettingsContextValue {
  settings: StoreSettings | null;
  /** The store's own name, as shoppers should read it. */
  storeName: string;
  /** False when the store has its online shop switched off, so the shopping pages are closed. */
  sellsOnline: boolean;
  flags: FeatureFlags;
  rolePermissions: RolePermissions;
  canAccessModule: (role: string | undefined, mod: keyof StaffModuleFlags) => boolean;
  refreshSettings: () => Promise<void>;
  setSettings: (next: StoreSettings) => void;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: null,
  storeName: UNNAMED_STORE,
  sellsOnline: true,
  flags: DEFAULT_FLAGS,
  rolePermissions: DEFAULT_ROLE_PERMISSIONS,
  canAccessModule: () => true,
  refreshSettings: async () => {},
  setSettings: () => {},
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const { admin, user } = useAuth();
  const activeStoreId = admin?.storeId ?? user?.storeId ?? null;
  const isStaff = admin !== null;
  const latestRequest = useRef(0);

  const refreshSettings = useCallback(async () => {
    const request = ++latestRequest.current;
    // Visitors and customers only get the public subset; the module switches and the plan are for signed-in staff.
    const load = isStaff ? api.getManagedSettings : api.getStoreSettings;
    try {
      const next = await load();
      // The first request asks for the store visited last time, before the address has been looked up. If that reply comes
      // in late it must not replace this store's name and UPI details.
      if (request === latestRequest.current) setSettings(next);
    } catch {
      // keep default flags if backend is unreachable during initial render
    }
  }, [isStaff]);

  useEffect(() => {
    void refreshSettings();
  }, [refreshSettings, activeStoreId]);

  const flags: FeatureFlags = {
    ...DEFAULT_FLAGS,
    ...(settings?.featureFlags ?? {}),
  };

  const rolePermissions: RolePermissions = {
    MANAGER: { ...DEFAULT_ROLE_PERMISSIONS.MANAGER, ...(settings?.rolePermissions?.MANAGER ?? {}) },
    CASHIER: { ...DEFAULT_ROLE_PERMISSIONS.CASHIER, ...(settings?.rolePermissions?.CASHIER ?? {}) },
    WAREHOUSE: { ...DEFAULT_ROLE_PERMISSIONS.WAREHOUSE, ...(settings?.rolePermissions?.WAREHOUSE ?? {}) },
  };

  const canAccessModule = useCallback(
    (role: string | undefined, mod: keyof StaffModuleFlags): boolean => {
      const storeEnabled = mod === 'products' || mod === 'inventory' ? true : Boolean(flags[mod]);
      if (!storeEnabled) return false;
      if (!role || role === 'ADMIN') return true;
      if (admin?.customRolePermissions) {
        return admin.customRolePermissions[mod] === true;
      }
      if (role === 'MANAGER' || role === 'CASHIER' || role === 'WAREHOUSE') {
        return Boolean(rolePermissions[role as StaffRoleKey]?.[mod]);
      }
      return false;
    },
    [flags, rolePermissions, admin?.customRolePermissions],
  );

  return (
    <SettingsContext.Provider
      value={{
        settings,
        storeName: settings?.storeName || UNNAMED_STORE,
        sellsOnline: settings?.onlineStore !== false,
        flags,
        rolePermissions,
        canAccessModule,
        refreshSettings,
        setSettings,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
