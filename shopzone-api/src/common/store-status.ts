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
