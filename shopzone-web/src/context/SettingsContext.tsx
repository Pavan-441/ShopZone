import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../core/api';
import type {
  FeatureFlags,
  RolePermissions,
  StaffModuleFlags,
  StaffRoleKey,
  StoreSettings,
} from '../core/models';
import { LIMITED_TO, moduleOf, type RoleOperation } from '../core/roleOperations';
import { getStorefrontUrl } from '../core/storefrontUrl';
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

/** How long to wait before asking for the settings again after a failure; the last wait repeats. */
const RETRY_WAITS_MS = [1_000, 3_000, 10_000];

interface SettingsContextValue {
  settings: StoreSettings | null;
  /** The online shop of the store this device works for. Null while that is unknown, or when the store does not sell online. */
  storefrontUrl: string | null;
  flags: FeatureFlags;
  rolePermissions: RolePermissions;
  canAccessModule: (role: string | undefined, mod: keyof StaffModuleFlags) => boolean;
  /** Whether the signed-in person may do this. The API checks it too; this only decides what to show. */
  can: (operation: RoleOperation) => boolean;
  /** False until a signed-in staff member's own store settings have loaded; modules count as closed until then. */
  flagsReady: boolean;
  refreshSettings: () => Promise<void>;
  setSettings: (next: StoreSettings) => void;
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: null,
  storefrontUrl: null,
  flags: DEFAULT_FLAGS,
  rolePermissions: DEFAULT_ROLE_PERMISSIONS,
  canAccessModule: () => true,
  can: () => true,
  flagsReady: true,
  refreshSettings: async () => {},
  setSettings: () => {},
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<StoreSettings | null>(null);
  const { admin, user, boundLocation } = useAuth();
  // A counter that is activated but locked already belongs to a store; unless it is named, the API answers for store 1.
  const counterStoreId = boundLocation?.storeId;
  const activeStoreId = admin?.storeId ?? counterStoreId ?? user?.storeId ?? null;
  const isStaff = admin !== null;
  const latestRequest = useRef(0);

  /** Asks once. False when that failed, unless a newer request has taken over. */
  const loadOnce = useCallback(async (): Promise<boolean> => {
    const request = ++latestRequest.current;
    // Visitors and customers only get the public subset; the module switches and the plan are for signed-in staff.
    const next = await (isStaff ? api.getManagedSettings() : api.getStoreSettings(counterStoreId)).catch(() => null);
    // Signing in or activating a counter starts a newer request, which a slower earlier reply must not undo.
    if (request !== latestRequest.current) return true;
    if (next) setSettings(next);
    return next !== null;
  }, [isStaff, counterStoreId]);

  const refreshSettings = useCallback(async () => {
    await loadOnce();
  }, [loadOnce]);

  // Reload on every sign-in (a new token), not only on a store change: a PIN unlock at the same counter is a new user.
  // A failed load is tried again until it works: without the settings, staff see no module at all.
  useEffect(() => {
    let timer: number | undefined;
    let ended = false;
    const load = async (attempt: number): Promise<void> => {
      if ((await loadOnce()) || ended) return;
      const wait = RETRY_WAITS_MS[Math.min(attempt, RETRY_WAITS_MS.length - 1)];
      timer = window.setTimeout(() => void load(attempt + 1), wait);
    };
    void load(0);
    return () => {
      ended = true;
      window.clearTimeout(timer);
    };
  }, [loadOnce, activeStoreId, admin?.token]);

  // Until the staff member's own store settings arrive, the plan's switches are unknown: treat modules as closed
  // instead of assuming everything is on, so no screen opens (and calls the API) for a module the plan leaves out.
  const flagsReady =
    !isStaff || (settings !== null && settings.featureFlags != null && (activeStoreId === null || settings.id === activeStoreId));

  const flags: FeatureFlags = {
    ...DEFAULT_FLAGS,
    ...(settings?.featureFlags ?? {}),
  };

  const isThisStore = settings !== null && (activeStoreId === null || settings.id === activeStoreId);
  const storefrontUrl =
    isThisStore && settings.slug && settings.onlineStore !== false ? getStorefrontUrl(settings.slug) : null;

  const rolePermissions: RolePermissions = {
    MANAGER: { ...DEFAULT_ROLE_PERMISSIONS.MANAGER, ...(settings?.rolePermissions?.MANAGER ?? {}) },
    CASHIER: { ...DEFAULT_ROLE_PERMISSIONS.CASHIER, ...(settings?.rolePermissions?.CASHIER ?? {}) },
    WAREHOUSE: { ...DEFAULT_ROLE_PERMISSIONS.WAREHOUSE, ...(settings?.rolePermissions?.WAREHOUSE ?? {}) },
  };

  const canAccessModule = useCallback(
    (role: string | undefined, mod: keyof StaffModuleFlags): boolean => {
      if (!flagsReady) return false;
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
    [flagsReady, flags, rolePermissions, admin?.customRolePermissions],
  );

  const can = useCallback(
    (operation: RoleOperation): boolean => {
      const role = admin?.role;
      if (!canAccessModule(role, moduleOf(operation))) return false;
      if (!role || role === 'ADMIN') return true;
      const limitedTo: readonly string[] | undefined = LIMITED_TO[operation];
      if (limitedTo && !limitedTo.includes(role)) return false;
      return admin?.customRolePermissions?.operations?.includes(operation) ?? true;
    },
    [canAccessModule, admin?.role, admin?.customRolePermissions],
  );

  return (
    <SettingsContext.Provider
      value={{ settings, storefrontUrl, flags, rolePermissions, canAccessModule, can, flagsReady, refreshSettings, setSettings }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings() {
  return useContext(SettingsContext);
}
