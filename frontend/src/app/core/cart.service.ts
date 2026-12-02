import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { cartSubtotal, itemCount } from './catalog';
import { CartItem, Product } from './models';

export const MAX_QTY = 10;

@Injectable({ providedIn: 'root' })
export class CartService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  readonly items = signal<CartItem[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly count = computed(() => itemCount(this.items()));
  readonly subtotal = computed(() => cartSubtotal(this.items()));
  private readonly byProduct = computed(() => new Map(this.items().map(i => [i.products?.id, i])));

  constructor() {
    effect(() => {
      const user = this.auth.user();
      untracked(() => (user ? this.refresh() : this.reset()));
    });
  }

  itemFor(productId: number): CartItem | undefined {
    return this.byProduct().get(productId);
  }

  async refresh(): Promise<void> {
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

  async add(product: Product, quantity = 1): Promise<void> {
    const user = this.auth.user();
    if (!user) throw new Error('NOT_LOGGED_IN');
    const existing = this.itemFor(product.id);
    const qty = Math.min(quantity, MAX_QTY - (existing?.quantity ?? 0));
    if (qty <= 0) return;
    await firstValueFrom(this.api.addToCart({ userId: user.id, productId: product.id, quantity: qty }));
    await this.refresh();
  }

  async setQuantity(item: CartItem, quantity: number): Promise<void> {
    if (quantity < 1) return this.remove(item);
    const qty = Math.min(quantity, MAX_QTY);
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
}
