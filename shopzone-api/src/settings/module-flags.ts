import { grantedOperations, type RoleOperation } from './role-operations';

/** Which parts of the app a store has paid for, and which parts each staff role may open. */
export interface FeatureFlags {
  pos: boolean;
  onlineStore: boolean;
  b2bMode: boolean;
  khata: boolean;
  purchases: boolean;
  returns: boolean;
  promos: boolean;
  analytics: boolean;
}

export interface StaffModuleFlags extends FeatureFlags {
  products: boolean;
  inventory: boolean;
}

/** What a custom role may open, and what it may do there. */
export interface CustomRolePermissions extends StaffModuleFlags {
  operations: RoleOperation[];
}

export type StaffRoleKey = 'MANAGER' | 'CASHIER' | 'WAREHOUSE';

export type RolePermissions = Record<StaffRoleKey, StaffModuleFlags>;

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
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
  MANAGER: {
    pos: true,
    onlineStore: true,
    b2bMode: true,
    khata: true,
    purchases: true,
    returns: true,
    promos: true,
    analytics: true,
    products: true,
    inventory: true,
  },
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

export const PLAN_PRESETS: Record<'SILVER' | 'GOLD' | 'PREMIUM', FeatureFlags> =
  {
    SILVER: {
      pos: true,
      onlineStore: false,
      b2bMode: false,
      khata: true,
      purchases: false,
      returns: false,
      promos: false,
      analytics: false,
    },
    GOLD: {
      pos: true,
      onlineStore: true,
      b2bMode: false,
      khata: true,
      purchases: true,
      returns: true,
      promos: true,
      analytics: false,
    },
    PREMIUM: { ...DEFAULT_FEATURE_FLAGS },
  };

/** JSON text as an unknown value; `undefined` when it is empty or not JSON. */
export function parseJson(raw: string | null | undefined): unknown {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

/** A field of an unknown value, `undefined` when the value is not an object. */
export const field = (value: unknown, key: string): unknown =>
  typeof value === 'object' && value !== null
    ? Reflect.get(value, key)
    : undefined;

const flag = (source: unknown, key: string, fallback: boolean): boolean => {
  const value = field(source, key);
  return typeof value === 'boolean' ? value : fallback;
};

/** Flags from stored or submitted data over `base`. Anything that is not a boolean, and any unknown key, is ignored. */
export function readFeatureFlags(
  source: unknown,
  base: FeatureFlags = DEFAULT_FEATURE_FLAGS,
): FeatureFlags {
  return {
    pos: flag(source, 'pos', base.pos),
    onlineStore: flag(source, 'onlineStore', base.onlineStore),
    b2bMode: flag(source, 'b2bMode', base.b2bMode),
    khata: flag(source, 'khata', base.khata),
    purchases: flag(source, 'purchases', base.purchases),
    returns: flag(source, 'returns', base.returns),
    promos: flag(source, 'promos', base.promos),
    analytics: flag(source, 'analytics', base.analytics),
  };
}

export function readModuleFlags(
  source: unknown,
  base: StaffModuleFlags,
): StaffModuleFlags {
  return {
    ...readFeatureFlags(source, base),
    products: flag(source, 'products', base.products),
    inventory: flag(source, 'inventory', base.inventory),
  };
}

export function readRolePermissions(
  source: unknown,
  base: RolePermissions = DEFAULT_ROLE_PERMISSIONS,
): RolePermissions {
  return {
    MANAGER: readModuleFlags(field(source, 'MANAGER'), base.MANAGER),
    CASHIER: readModuleFlags(field(source, 'CASHIER'), base.CASHIER),
    WAREHOUSE: readModuleFlags(field(source, 'WAREHOUSE'), base.WAREHOUSE),
  };
}

export const parseFlags = (raw: string | null | undefined): FeatureFlags =>
  readFeatureFlags(parseJson(raw));

export const parseRolePermissions = (
  raw: string | null | undefined,
): RolePermissions => readRolePermissions(parseJson(raw));

const NO_MODULES: StaffModuleFlags = {
  pos: false,
  onlineStore: false,
  b2bMode: false,
  khata: false,
  purchases: false,
  returns: false,
  promos: false,
  analytics: false,
  products: false,
  inventory: false,
};

/** A custom role's permissions from stored or submitted data. Only modules named as `true` are open. */
export function readCustomRole(source: unknown): CustomRolePermissions {
  const modules = readModuleFlags(source, NO_MODULES);
  return {
    ...modules,
    operations: grantedOperations(
      field(source, 'operations'),
      (module) => modules[module],
    ),
  };
}

/**
 * What a person's custom role lets them do. `null` means they have no custom role. A role that is switched off, or whose
 * permissions cannot be read, gives access to nothing rather than falling back to the standard role.
 */
export function parseCustomRole(
  role: { permissionsJson: string; active: boolean } | null | undefined,
): CustomRolePermissions | null {
  if (!role) return null;
  return readCustomRole(role.active ? parseJson(role.permissionsJson) : null);
}
