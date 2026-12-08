import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { cartSubtotal, itemCount } from './catalog';
import { CartItem, Product } from './models';
import { storage } from './storage';

export const MAX_QTY = 10;
export const GUEST_CART_KEY = 'guestCart';

interface GuestLine {
  product: Product;
  quantity: number;
}

// Shoppers can fill a cart before logging in. It lives in this browser and moves to their account on login.
// Guest items use negative ids (minus the product id) so they never collide with server cart item ids.
@Injectable({ providedIn: 'root' })
export class CartService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  readonly items = signal<CartItem[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly count = computed(() => itemCount(this.items()));
  readonly subtotal = computed(() => cartSubtotal(this.items()));
  readonly isGuest = computed(() => !this.auth.isLoggedIn());
  private readonly byProduct = computed(() => new Map(this.items().map(i => [i.products?.id, i])));
  private merging: Promise<void> | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.user();
      untracked(() => {
        if (!user) return this.loadGuest();
        this.loaded.set(false);
        this.merging = this.mergeGuestCart().finally(() => (this.merging = null));
      });
    });
  }

  itemFor(productId: number): CartItem | undefined {
    return this.byProduct().get(productId);
  }

  async refresh(): Promise<void> {
    if (this.merging) return this.merging;
    return this.loadFromServer();
  }

  async add(product: Product, quantity = 1): Promise<void> {
    const user = this.auth.user();
    const existing = this.itemFor(product.id);
    const qty = Math.min(quantity, MAX_QTY - (existing?.quantity ?? 0));
    if (qty <= 0) return;
    if (!user) {
      this.saveGuest(existing ? this.items().map(i => (i === existing ? { ...i, quantity: i.quantity + qty } : i)) : [...this.items(), guestItem(product, qty)]);
      return;
    }
    await firstValueFrom(this.api.addToCart({ userId: user.id, productId: product.id, quantity: qty }));
    await this.refresh();
  }

  async setQuantity(item: CartItem, quantity: number): Promise<void> {
    if (quantity < 1) return this.remove(item);
    const qty = Math.min(quantity, MAX_QTY);
    if (item.id < 0) {
      this.saveGuest(this.items().map(i => (i.id === item.id ? { ...i, quantity: qty } : i)));
      return;
    }
    const previous = this.items();
    this.items.update(list => list.map(i => (i.id === item.id ? { ...i, quantity: qty } : i)));
    try {
      await firstValueFrom(this.api.updateCartItem(item.id, qty));
    } catch (e) {
      this.items.set(previous);
      throw e;
    }
  }

  async remove(item: CartItem): Promise<void> {
    if (item.id < 0) {
      this.saveGuest(this.items().filter(i => i.id !== item.id));
      return;
    }
    const previous = this.items();
    this.items.update(list => list.filter(i => i.id !== item.id));
    try {
      await firstValueFrom(this.api.deleteCartItem(item.id));
    } catch (e) {
      this.items.set(previous);
      throw e;
    }
  }

  // The backend clears the cart when an order is placed.
  reset(): void {
    this.items.set([]);
    this.loaded.set(false);
  }

  private async loadFromServer(): Promise<void> {
    const user = this.auth.user();
    if (!user || typeof window === 'undefined') return;
    this.loading.set(true);
    try {
      const items = await firstValueFrom(this.api.getCartItems(user.id));
      this.items.set((items ?? []).filter(i => i.products));
    } finally {
      this.loading.set(false);
      this.loaded.set(true);
    }
  }

  // Adds anything picked while logged out to the account cart, respecting the per-item limit.
  private async mergeGuestCart(): Promise<void> {
    const user = this.auth.user();
    const guest = readGuest();
    if (!user || typeof window === 'undefined') return;
    if (!guest.length) return this.loadFromServer();
    // Claim the guest cart first so another open tab reacting to the same login can't add it twice.
    storage.remove(GUEST_CART_KEY);
    this.items.set([]);
    const existing = await firstValueFrom(this.api.getCartItems(user.id)).catch(() => [] as CartItem[]);
    const inCart = new Map((existing ?? []).map(i => [i.products?.id, i.quantity]));
    for (const line of guest) {
      const qty = Math.min(line.quantity, MAX_QTY - (inCart.get(line.product.id) ?? 0));
      if (qty <= 0) continue;
      try {
        await firstValueFrom(this.api.addToCart({ userId: user.id, productId: line.product.id, quantity: qty }));
      } catch {
        /* product may have been removed from the catalogue; skip it */
      }
    }
    await this.loadFromServer();
  }

  private loadGuest(): void {
    this.items.set(readGuest().map(l => guestItem(l.product, l.quantity)));
    this.loaded.set(true);
  }

  private saveGuest(items: CartItem[]): void {
    this.items.set(items);
    if (items.length) {
      storage.setJson(GUEST_CART_KEY, items.map(i => ({ product: i.products, quantity: i.quantity }) satisfies GuestLine));
    } else {
      storage.remove(GUEST_CART_KEY);
    }
  }
}

function guestItem(product: Product, quantity: number): CartItem {
  return { id: -product.id, quantity, products: product };
}

function readGuest(): GuestLine[] {
  const lines = storage.getJson<GuestLine[]>(GUEST_CART_KEY, []);
  return Array.isArray(lines) ? lines.filter(l => l?.product?.id && l.quantity > 0) : [];
}
