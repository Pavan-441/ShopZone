import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { categoriesOf } from './catalog';
import { Product } from './models';
import { storage } from './storage';

const RECENT_KEY = 'recentlyViewed';
const STALE_AFTER_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class CatalogService {
  private api = inject(ApiService);

  readonly products = signal<Product[]>([]);
  readonly loading = signal(false);
  readonly loaded = signal(false);
  readonly error = signal<string | null>(null);
  readonly categories = computed(() => categoriesOf(this.products()));
  readonly recentIds = signal<number[]>(storage.getJson<number[]>(RECENT_KEY, []));
  readonly recentlyViewed = computed(() => {
    const byId = new Map(this.products().map(p => [p.id, p]));
    return this.recentIds().map(id => byId.get(id)).filter((p): p is Product => !!p);
  });

  private lastFetch = 0;
  private inflight: Promise<void> | null = null;

  // Callers can call this freely; it only refetches when the cache is stale.
  load(force = false): Promise<void> {
    if (this.inflight) return this.inflight;
    if (!force && this.loaded() && Date.now() - this.lastFetch < STALE_AFTER_MS) return Promise.resolve();
    this.loading.set(true);
    this.inflight = firstValueFrom(this.api.getProducts())
      .then(list => {
        this.products.set((list ?? []).map(p => ({ ...p, price: Number(p.price) || 0 })));
        this.error.set(null);
        this.lastFetch = Date.now();
      })
      .catch(() => this.error.set('We couldn’t load products right now. Please try again.'))
      .finally(() => {
        this.loading.set(false);
        this.loaded.set(true);
        this.inflight = null;
      });
    return this.inflight;
  }

  find(id: number): Product | undefined {
    return this.products().find(p => p.id === id);
  }

  markViewed(id: number): void {
    const ids = [id, ...this.recentIds().filter(x => x !== id)].slice(0, 12);
    this.recentIds.set(ids);
    storage.setJson(RECENT_KEY, ids);
  }
}
