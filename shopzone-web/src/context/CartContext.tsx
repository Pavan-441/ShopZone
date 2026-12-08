import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api } from '../core/api';
import { itemCount, type CartItem, type Product } from '../core/models';
import { useAuth } from './AuthContext';

export const MAX_QTY = 10;
export const GUEST_CART_KEY = 'guestCart';

interface GuestLine {
  product: Product;
  quantity: number;
}

function readGuest(): GuestLine[] {
  try {
    const raw = localStorage.getItem(GUEST_CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as GuestLine[];
    return Array.isArray(parsed) ? parsed.filter((l) => l?.product?.id && l.quantity > 0) : [];
  } catch {
    return [];
  }
}

function toGuestItem(product: Product, quantity: number): CartItem {
  return { id: -product.id, quantity, products: product };
}

interface CartContextValue {
  items: CartItem[];
  loading: boolean;
  loaded: boolean;
  count: number;
  subtotal: number;
  isGuest: boolean;
  itemFor: (productId: number) => CartItem | undefined;
  refresh: () => Promise<void>;
  add: (product: Product, quantity?: number) => Promise<void>;
  setQuantity: (item: CartItem, quantity: number) => Promise<void>;
  remove: (item: CartItem) => Promise<void>;
  reset: () => void;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const mergingRef = useRef<Promise<void> | null>(null);

  const loadFromServer = useCallback(async (userId: number) => {
    setLoading(true);
    try {
      const serverItems = await api.getCartItems(userId);
      setItems((serverItems ?? []).filter((i) => i.products));
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      setItems(readGuest().map((l) => toGuestItem(l.product, l.quantity)));
      setLoaded(true);
      return;
    }

    setLoaded(false);
    const guest = readGuest();
    if (guest.length === 0) {
      void loadFromServer(user.id);
      return;
    }

    localStorage.removeItem(GUEST_CART_KEY);
    setItems([]);
    const mergePromise = (async () => {
      const existing = await api.getCartItems(user.id).catch(() => [] as CartItem[]);
      const inCart = new Map(existing.map((i) => [i.products?.id, i.quantity]));
      for (const line of guest) {
        const qty = Math.min(line.quantity, MAX_QTY - (inCart.get(line.product.id) ?? 0));
        if (qty <= 0) continue;
        try {
          await api.addToCart({ userId: user.id, productId: line.product.id, quantity: qty });
        } catch {
          // Product may no longer exist
        }
      }
      await loadFromServer(user.id);
    })().finally(() => {
      mergingRef.current = null;
    });

    mergingRef.current = mergePromise;
  }, [user, loadFromServer]);

  const saveGuest = useCallback((next: CartItem[]) => {
    setItems(next);
    if (next.length > 0) {
      localStorage.setItem(
        GUEST_CART_KEY,
        JSON.stringify(next.map((i) => ({ product: i.products, quantity: i.quantity }))),
      );
    } else {
      localStorage.removeItem(GUEST_CART_KEY);
    }
  }, []);

  const refresh = useCallback(async () => {
    if (mergingRef.current) return mergingRef.current;
    if (user) await loadFromServer(user.id);
  }, [user, loadFromServer]);

  const itemFor = useCallback(
    (productId: number) => items.find((i) => i.products?.id === productId),
    [items],
  );

  const add = useCallback(
    async (product: Product, quantity = 1) => {
      const existing = items.find((i) => i.products?.id === product.id);
      const qty = Math.min(quantity, MAX_QTY - (existing?.quantity ?? 0));
      if (qty <= 0) return;

      if (!user) {
        const next = existing
          ? items.map((i) => (i === existing ? { ...i, quantity: i.quantity + qty } : i))
          : [...items, toGuestItem(product, qty)];
        saveGuest(next);
        return;
      }

      await api.addToCart({ userId: user.id, productId: product.id, quantity: qty });
      await refresh();
    },
    [items, user, saveGuest, refresh],
  );

  const remove = useCallback(
    async (item: CartItem) => {
      if (item.id < 0) {
        saveGuest(items.filter((i) => i.id !== item.id));
        return;
      }
      const prev = items;
      setItems(items.filter((i) => i.id !== item.id));
      try {
        await api.removeCartItem(item.id);
      } catch (e) {
        setItems(prev);
        throw e;
      }
    },
    [items, saveGuest],
  );

  const setQuantity = useCallback(
    async (item: CartItem, quantity: number) => {
      if (quantity < 1) return remove(item);
      const qty = Math.min(quantity, MAX_QTY);
      if (item.id < 0) {
        saveGuest(items.map((i) => (i.id === item.id ? { ...i, quantity: qty } : i)));
        return;
      }
      const prev = items;
      setItems(items.map((i) => (i.id === item.id ? { ...i, quantity: qty } : i)));
      try {
        await api.updateCartItem(item.id, qty);
      } catch (e) {
        setItems(prev);
        throw e;
      }
    },
    [items, remove, saveGuest],
  );

  const reset = useCallback(() => {
    setItems([]);
    setLoaded(false);
  }, []);

  const count = itemCount(items);
  const subtotal = items.reduce((s, i) => s + (i.products?.price ?? 0) * (i.quantity || 0), 0);

  return (
    <CartContext.Provider
      value={{
        items,
        loading,
        loaded,
        count,
        subtotal,
        isGuest: !user,
        itemFor,
        refresh,
        add,
        setQuantity,
        remove,
        reset,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used within CartProvider');
  return ctx;
}
