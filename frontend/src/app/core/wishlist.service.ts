import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { Product } from './models';
import { storage } from './storage';

// The backend has no wishlist API yet, so it is kept per user in this browser.
@Injectable({ providedIn: 'root' })
export class WishlistService {
  private auth = inject(AuthService);

  readonly items = signal<Product[]>([]);
  readonly count = computed(() => this.items().length);
  private readonly ids = computed(() => new Set(this.items().map(p => p.id)));

  constructor() {
    effect(() => {
      const user = this.auth.user();
      untracked(() => this.items.set(user ? storage.getJson<Product[]>(this.key(user.id), []) : []));
    });
  }

  has(productId: number): boolean {
    return this.ids().has(productId);
  }

  // Returns true when the product is now saved.
  toggle(product: Product): boolean {
    if (this.has(product.id)) {
      this.remove(product.id);
      return false;
    }
    this.add(product);
    return true;
  }

  add(product: Product): void {
    if (this.has(product.id)) return;
    const { id, name, price, imageUrl, category, description } = product;
    this.save([{ id, name, price, imageUrl, category, description }, ...this.items()]);
  }

  remove(productId: number): void {
    this.save(this.items().filter(p => p.id !== productId));
  }

  private save(items: Product[]): void {
    const user = this.auth.user();
    if (!user) return;
    this.items.set(items);
    storage.setJson(this.key(user.id), items);
  }

  private key(userId: number): string {
    return `wishlist_${userId}`;
  }
}
