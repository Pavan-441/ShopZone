import type { StoreSettings } from './models';
import { RAZORPAY_ENABLED } from './razorpay';

/**
 * Shown until the store's own name is known. Never "ShopZone": every store shares this app, and its shoppers deal with the
 * store, not with the platform.
 */
export const UNNAMED_STORE = 'Online shop';

/** The platform's own store, the only one whose logo is the ShopZone logo. */
const PLATFORM_STORE_ID = 1;

/** Address of the store's logo. Stores cannot upload one yet, so theirs is a tile with the initial of their name. */
export function storeLogo(store: Pick<StoreSettings, 'id' | 'storeName'> | null): string {
  if (store?.id === PLATFORM_STORE_ID) return '/assets/ShopZone Logo.png';
  // Only a letter or digit is used, so the name can never add markup to the image.
  const initial = /[\p{L}\p{N}]/u.exec(store?.storeName ?? '')?.[0];
  if (!initial) return '/assets/shop.svg';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#e06a0e"/><text x="32" y="33" font-family="system-ui, sans-serif" font-size="38" font-weight="700" fill="#fff" text-anchor="middle" dominant-baseline="central">${initial.toUpperCase()}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** The ways to pay this store really offers. Cash on delivery always works; paying by UPI needs the store's UPI id. */
export function paymentMethods(store: Pick<StoreSettings, 'upiId'> | null): readonly string[] {
  return [
    ...(store?.upiId || RAZORPAY_ENABLED ? ['UPI'] : []),
    ...(RAZORPAY_ENABLED ? ['cards', 'netbanking'] : []),
    'cash on delivery',
  ];
}

/** `UPI, cards or cash on delivery` */
export const eitherOf = (choices: readonly string[]): string =>
  new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(choices);
