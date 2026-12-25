const STOREFRONT_BASE = (import.meta.env.VITE_STOREFRONT_URL || 'http://localhost:5174').replace(/\/+$/, '');

export function toStoreSlug(nameOrSlug?: string | null): string {
  if (!nameOrSlug) return '';
  return nameOrSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export function getStorefrontUrl(nameOrSlug?: string | null): string {
  const slug = toStoreSlug(nameOrSlug);
  return slug ? `${STOREFRONT_BASE}/s/${slug}` : STOREFRONT_BASE;
}
