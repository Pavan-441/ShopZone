const STOREFRONT_BASE = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5174').replace(/\/+$/, '');

/**
 * A store's online shop. It takes the address saved for the store (`slug`), never a name: the owner can rename the store,
 * and a counter has a location name of its own, but the shop's address stays what it was when the store was created.
 */
export const getStorefrontUrl = (slug: string): string => `${STOREFRONT_BASE}/s/${encodeURIComponent(slug)}`;
