/**
 * Which store this storefront belongs to.
 *
 * All stores share one database, and the API only knows which store a visitor means from the `x-store-id` header, so a
 * visitor who is not signed in must say it. The store is, in order: a `?store=2` link (remembered for later visits),
 * the one remembered from an earlier visit, then `VITE_STORE_ID` from the build (one deployment per store). With none
 * of those the API uses the first store.
 */
import { useLocation } from 'react-router-dom';

const KEY = 'storefrontStoreId';

const asStoreId = (raw: string | null | undefined): string | null => {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? String(n) : null;
};

export function getStorefrontStoreId(): string | null {
  try {
    const fromLink = asStoreId(new URLSearchParams(window.location.search).get('store'));
    if (fromLink) {
      localStorage.setItem(KEY, fromLink);
      return fromLink;
    }
    return (
      asStoreId(localStorage.getItem('publicStoreId')) ??
      asStoreId(localStorage.getItem(KEY)) ??
      asStoreId(import.meta.env.VITE_STORE_ID)
    );
  } catch {
    return asStoreId(import.meta.env.VITE_STORE_ID);
  }
}

export function storePath(pathname: string, path: string): string {
  const m = pathname.match(/^\/s\/([^/]+)/);
  const base = m ? `/s/${m[1]}` : '';
  if (path === '/') return base || '/';
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

export function useStorePath() {
  const { pathname } = useLocation();
  return (path: string) => storePath(pathname, path);
}

/** Where to go after signing in: the page asked for, as long as it is inside this app, else `fallback`. */
export function safeReturnUrl(raw: string | null, fallback = '/'): string {
  return raw && raw.startsWith('/') && !raw.startsWith('//') ? raw : fallback;
}

/** Headers that name the storefront's store, for requests made before anyone is signed in (login, sign-up). */
export function storefrontHeaders(): Record<string, string> {
  const id = getStorefrontStoreId();
  return id ? { 'x-store-id': id } : {};
}
