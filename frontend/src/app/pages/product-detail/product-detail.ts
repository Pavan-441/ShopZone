import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { CartService, MAX_QTY } from '../../core/cart.service';
import { sameCategory } from '../../core/catalog';
import { CatalogService } from '../../core/catalog.service';
import { Product } from '../../core/models';
import { ShopActions } from '../../core/shop-actions.service';
import { WishlistService } from '../../core/wishlist.service';
import { ProductImage } from '../../shared/product-image';
import { ProductRail } from '../../shared/product-rail';

@Component({
  selector: 'sz-product-detail',
  imports: [RouterLink, CurrencyPipe, ProductImage, ProductRail],
  templateUrl: './product-detail.html',
  styleUrl: './product-detail.css'
})
export class ProductDetail {
  readonly id = input.required<string>();

  private api = inject(ApiService);
  private title = inject(Title);
  protected catalog = inject(CatalogService);
  protected cart = inject(CartService);
  protected wishlist = inject(WishlistService);
  protected actions = inject(ShopActions);

  protected product = signal<Product | null>(null);
  protected loading = signal(true);
  protected notFound = signal(false);
  protected qty = signal(1);
  protected busy = signal(false);
  protected readonly qtyOptions = Array.from({ length: MAX_QTY }, (_, i) => i + 1);

  protected inCart = computed(() => {
    const p = this.product();
    return p ? this.cart.itemFor(p.id) : undefined;
  });

  protected similar = computed(() => {
    const p = this.product();
    if (!p) return [];
    const same = this.catalog.products().filter(x => x.id !== p.id && sameCategory(x.category, p.category));
    return same.length ? same : this.catalog.products().filter(x => x.id !== p.id).slice(0, 10);
  });

  constructor() {
    this.catalog.load();
    effect(() => {
      const id = Number(this.id());
      untracked(() => this.load(id));
    });
  }

  private async load(id: number): Promise<void> {
    this.qty.set(1);
    this.notFound.set(false);
    const cached = this.catalog.find(id);
    this.product.set(cached ?? null);
    this.loading.set(!cached);
    if (!id) {
      this.notFound.set(true);
      this.loading.set(false);
      return;
    }
    try {
      const p = await firstValueFrom(this.api.getProduct(id));
      this.product.set({ ...p, price: Number(p.price) || 0 });
      this.title.setTitle(`${p.name} | ShopZone`);
      if (typeof window !== 'undefined') this.catalog.markViewed(id);
    } catch {
      if (!cached) this.notFound.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  async addToCart(): Promise<void> {
    const p = this.product();
    if (!p) return;
    this.busy.set(true);
    await this.actions.addToCart(p, this.qty());
    this.busy.set(false);
  }

  async buyNow(): Promise<void> {
    const p = this.product();
    if (!p) return;
    this.busy.set(true);
    await this.actions.buyNow(p, this.qty());
    this.busy.set(false);
  }
}
