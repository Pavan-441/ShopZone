import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService, MAX_QTY } from '../core/cart.service';
import { Product } from '../core/models';
import { ShopActions } from '../core/shop-actions.service';
import { ToastService, errorMessage } from '../core/toast.service';
import { WishlistService } from '../core/wishlist.service';
import { ProductImage } from './product-image';

@Component({
  selector: 'sz-product-card',
  imports: [RouterLink, CurrencyPipe, ProductImage],
  // Cart and wishlist state only exist in the browser, so this card renders client-side.
  host: { ngSkipHydration: 'true', class: 'card' },
  template: `
    <a class="media img-frame" [routerLink]="['/products', product().id]" [attr.aria-label]="product().name">
      <img [szImg]="product().imageUrl" [alt]="product().name" />
    </a>
    <button
      type="button"
      class="wish"
      [class.on]="saved()"
      [attr.aria-pressed]="saved()"
      [attr.aria-label]="saved() ? 'Remove from wishlist' : 'Save to wishlist'"
      (click)="actions.toggleWishlist(product())">
      <i [class]="saved() ? 'fas fa-heart' : 'far fa-heart'"></i>
    </button>
    <div class="info">
      @if (product().category) {
        <span class="subtle">{{ product().category }}</span>
      }
      <a class="name line-clamp-2" [routerLink]="['/products', product().id]" [title]="product().name">{{ product().name }}</a>
      <div class="price">{{ product().price | currency: 'INR' : 'symbol' : '1.0-2' }}</div>
      <div class="cta">
        @if (inCart(); as item) {
          <div class="qty" role="group" [attr.aria-label]="'Quantity of ' + product().name">
            <button type="button" (click)="change(item.quantity - 1)" [disabled]="busy()" aria-label="Decrease quantity">−</button>
            <span aria-live="polite">{{ item.quantity }}</span>
            <button type="button" (click)="change(item.quantity + 1)" [disabled]="busy() || item.quantity >= max" aria-label="Increase quantity">+</button>
          </div>
        } @else {
          <button type="button" class="btn btn-accent btn-sm btn-block" (click)="add()" [disabled]="busy()">
            @if (busy()) { <span class="spinner"></span> } @else { <i class="fas fa-cart-plus"></i> }
            Add to cart
          </button>
        }
      </div>
    </div>
  `,
  styles: `
    :host { position: relative; display: flex; flex-direction: column; overflow: hidden; transition: box-shadow 0.2s, transform 0.2s; }
    :host:hover { box-shadow: var(--shadow); transform: translateY(-2px); }
    .media { aspect-ratio: 1; padding: 14px; border-bottom: 1px solid var(--border); }
    .media img { transition: transform 0.3s; }
    :host:hover .media img { transform: scale(1.04); }
    .wish {
      position: absolute; top: 8px; right: 8px; width: 34px; height: 34px; border-radius: 50%;
      border: 1px solid var(--border); background: rgba(255,255,255,0.95); color: var(--text-subtle); cursor: pointer;
    }
    .wish:hover, .wish.on { color: #e0245e; }
    .info { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px 12px; flex: 1; }
    .name { color: var(--text); font-weight: 500; font-size: 0.92rem; min-height: 2.6em; }
    .name:hover { color: var(--blue-600); text-decoration: none; }
    .price { font-size: 1.05rem; margin-top: 2px; }
    .cta { margin-top: auto; padding-top: 8px; display: flex; justify-content: center; }
    .qty { width: 100%; justify-content: space-between; }
  `
})
export class ProductCard {
  readonly product = input.required<Product>();
  protected actions = inject(ShopActions);
  private cart = inject(CartService);
  private wishlist = inject(WishlistService);
  private toast = inject(ToastService);
  protected busy = signal(false);
  protected readonly max = MAX_QTY;
  protected saved = computed(() => this.wishlist.has(this.product().id));
  protected inCart = computed(() => this.cart.itemFor(this.product().id));

  async add(): Promise<void> {
    this.busy.set(true);
    await this.actions.addToCart(this.product());
    this.busy.set(false);
  }

  async change(qty: number): Promise<void> {
    const item = this.inCart();
    if (!item) return;
    this.busy.set(true);
    try {
      await this.cart.setQuantity(item, qty);
    } catch (e) {
      this.toast.error(errorMessage(e, 'Could not update the quantity.'));
    } finally {
      this.busy.set(false);
    }
  }
}
