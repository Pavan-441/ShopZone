import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api } from '../core/api';
import type { Product } from '../core/models';
import { useAuth } from './AuthContext';

interface WishlistContextValue {
  items: Product[];
  count: number;
  has: (id: number) => boolean;
  toggle: (product: Product) => boolean;
  remove: (id: number) => void;
}

const WishlistContext = createContext<WishlistContextValue | null>(null);

const GUEST_KEY = 'wishlist_guest';

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Product[]>([]);

  const storageKey = user ? `wishlist_${user.id}` : GUEST_KEY;

  useEffect(() => {
    let active = true;
    try {
      const raw = localStorage.getItem(storageKey);
      setItems(raw ? (JSON.parse(raw) as Product[]) : []);
    } catch {
      setItems([]);
    }

    if (user) {
      api
        .getWishlist()
        .then((serverItems) => {
          if (!active) return;
          setItems(serverItems);
          localStorage.setItem(storageKey, JSON.stringify(serverItems));
        })
        .catch(() => {
          // Keep cached localStorage fallback if offline/error
        });
    }

    return () => {
      active = false;
    };
  }, [user, storageKey]);

  const persist = useCallback(
    (next: Product[]) => {
      setItems(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
    },
    [storageKey],
  );

  const has = useCallback((id: number) => items.some((p) => p.id === id), [items]);

  const toggle = useCallback(
    (product: Product) => {
      const exists = items.some((p) => p.id === product.id);
      if (exists) {
        persist(items.filter((p) => p.id !== product.id));
        if (user) void api.removeFromWishlist(product.id).catch(() => undefined);
        return false;
      }
      persist([product, ...items]);
      if (user) void api.addToWishlist(product.id).catch(() => undefined);
      return true;
    },
    [items, persist, user],
  );

  const remove = useCallback(
    (id: number) => {
      persist(items.filter((p) => p.id !== id));
      if (user) void api.removeFromWishlist(id).catch(() => undefined);
    },
    [items, persist, user],
  );

  return (
    <WishlistContext.Provider value={{ items, count: items.length, has, toggle, remove }}>
      {children}
    </WishlistContext.Provider>
  );
}

export function useWishlist() {
  const ctx = useContext(WishlistContext);
  if (!ctx) throw new Error('useWishlist must be used within WishlistProvider');
  return ctx;
}
