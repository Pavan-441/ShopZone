import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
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

export function WishlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<Product[]>([]);

  useEffect(() => {
    if (!user) {
      setItems([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`wishlist_${user.id}`);
      setItems(raw ? (JSON.parse(raw) as Product[]) : []);
    } catch {
      setItems([]);
    }
  }, [user]);

  const persist = useCallback(
    (next: Product[]) => {
      setItems(next);
      if (user) localStorage.setItem(`wishlist_${user.id}`, JSON.stringify(next));
    },
    [user],
  );

  const has = useCallback((id: number) => items.some((p) => p.id === id), [items]);

  const toggle = useCallback(
    (product: Product) => {
      if (items.some((p) => p.id === product.id)) {
        persist(items.filter((p) => p.id !== product.id));
        return false;
      }
      persist([product, ...items]);
      return true;
    },
    [items, persist],
  );

  const remove = useCallback((id: number) => persist(items.filter((p) => p.id !== id)), [items, persist]);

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
