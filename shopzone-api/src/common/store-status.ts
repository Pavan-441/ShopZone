import { parseFlags } from '../settings/module-flags';
import { DEFAULT_STORE_ID } from './store-context';

export interface StoreSubscription {
  readonly rentStatus: string;
  readonly planExpiresAt: Date | null;
}

/**
 * Whether a store may do business right now. A suspended or expired store cannot sign in staff and takes no new online
 * orders (nobody could fulfil them); its customers can still sign in and read their past orders. The first store is the
 * platform's own and has no subscription.
 */
export function isStoreOpen(
  storeId: number,
  store: StoreSubscription | null,
  now: Date = new Date(),
): boolean {
  if (storeId <= DEFAULT_STORE_ID || store === null) return true;
  if (store.rentStatus === 'SUSPENDED' || store.rentStatus === 'EXPIRED')
    return false;
  return store.planExpiresAt === null || now <= store.planExpiresAt;
}

export interface OnlineShop {
  readonly featureFlagsJson: string | null;
}

/** Whether the store has an online shop at all: its "Online Storefront" module. This is the switch itself, not the plan. */
export const sellsOnline = (store: OnlineShop): boolean =>
  parseFlags(store.featureFlagsJson).onlineStore;

/**
 * Whether the online shop takes new orders and sign-ups: it is switched on and the store is open. With the switch off
 * nobody on the staff can open online orders, so an order placed then would never be seen.
 *
 * Kept apart from `isStoreOpen`, which decides staff sign-in: a counter-only store must still be able to sell at its
 * counter. The switch also counts for the first store, which has no subscription.
 */
export const isShopOpen = (
  storeId: number,
  store: StoreSubscription & OnlineShop,
  now: Date = new Date(),
): boolean => sellsOnline(store) && isStoreOpen(storeId, store, now);
