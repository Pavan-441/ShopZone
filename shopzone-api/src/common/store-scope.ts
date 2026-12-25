import { Role } from './enums/role.enum';
import { DEFAULT_STORE_ID } from './store-context';

/**
 * Pure rules for deciding which store a request works in.
 *
 * - A signed-in user works in the store in their token. Nothing the browser sends can change that...
 * - ...except for the platform owner (an ADMIN whose own store is the first one), who may name any store with the
 *   `x-store-id` header to help a renter. That access is logged by the interceptor.
 * - A visitor who is not signed in (the public storefront) names the store with the same header; with no header it is
 *   the first store.
 */
/**
 * What a sign-in token may be used for. Only the Super Admin portal sign-in issues `platform`; the same account
 * unlocking a store counter gets `counter`, which carries no platform rights.
 */
export type TokenScope = 'platform' | 'store' | 'counter';

const TOKEN_SCOPES: readonly TokenScope[] = ['platform', 'store', 'counter'];

export interface StoreIdentity {
  readonly role: Role;
  readonly scope?: TokenScope;
  /** The store this request will work in. */
  readonly storeId?: number;
  /** The store the account itself lives in. Set by the login strategy; `storeId` may later point elsewhere (support). */
  readonly homeStoreId?: number;
}

export function isPlatformAdmin(user: StoreIdentity): boolean {
  return (
    user.role === Role.ADMIN &&
    user.scope === 'platform' &&
    (user.homeStoreId ?? user.storeId ?? DEFAULT_STORE_ID) === DEFAULT_STORE_ID
  );
}

export const isRole = (value: unknown): value is Role =>
  Object.values<unknown>(Role).includes(value);

/**
 * Who a verified login token says the caller is (role and store), or `undefined` if the payload is not shaped like
 * one of ours. Used on routes without a login guard to choose the store; it grants no access by itself.
 */
export function identityFromTokenPayload(
  payload: unknown,
): StoreIdentity | undefined {
  if (typeof payload !== 'object' || payload === null) return undefined;
  const role: unknown = Reflect.get(payload, 'role');
  const storeId: unknown = Reflect.get(payload, 'storeId');
  const rawScope: unknown = Reflect.get(payload, 'scope');
  if (!isRole(role)) return undefined;
  const scope = TOKEN_SCOPES.find((s) => s === rawScope);
  const home =
    typeof storeId === 'number' && Number.isInteger(storeId) && storeId > 0
      ? storeId
      : DEFAULT_STORE_ID;
  return { role, scope, storeId: home, homeStoreId: home };
}

/** A positive whole number from an `x-store-id` header, otherwise `undefined`. */
export function parseStoreHeader(
  raw: string | readonly string[] | undefined,
): number | undefined {
  const value = typeof raw === 'string' ? raw : raw?.[0];
  if (value === undefined) return undefined;
  const parsed = Number(value.trim());
  return Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export function resolveRequestStore(
  user: StoreIdentity | undefined,
  rawHeader: string | readonly string[] | undefined,
): number {
  const requested = parseStoreHeader(rawHeader);
  if (!user) return requested ?? DEFAULT_STORE_ID;
  const own = user.homeStoreId ?? user.storeId ?? DEFAULT_STORE_ID;
  return isPlatformAdmin(user) && requested !== undefined ? requested : own;
}
