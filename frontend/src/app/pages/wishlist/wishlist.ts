import { CurrencyPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService } from '../../core/cart.service';
import { Product } from '../../core/models';
import { ShopActions } from '../../core/shop-actions.service';
import { ToastService } from '../../core/toast.service';
import { WishlistService } from '../../core/wishlist.service';
import { ProductImage } from '../../shared/product-image';

@Component({
  selector: 'sz-wishlist',
  imports: [RouterLink, CurrencyPipe, ProductImage],
  template: `
    <div class="container page">
      <nav class="crumbs" aria-label="Breadcrumb">
        <a routerLink="/">Home</a> <i class="fas fa-chevron-right"></i>
        <a routerLink="/account">My Account</a> <i class="fas fa-chevron-right"></i>
        <span>Wishlist</span>
      </nav>

      @if (!wishlist.count()) {
        <div class="card empty">
          <div class="empty-icon"><i class="far fa-heart"></i></div>
          <h1>Your wishlist is empty</h1>
          <p>Tap the heart on any product to save it here for later.</p>
          <div class="row"><a routerLink="/products" class="btn btn-accent btn-lg">Discover products</a></div>
        </div>
      } @else {
        <section class="card">
          <div class="card-head"><h1 class="h">My Wishlist <span class="muted">({{ wishlist.count() }})</span></h1></div>
          @for (p of wishlist.items(); track p.id) {
            <article class="line">
              <a class="img-frame thumb" [routerLink]="['/products', p.id]"><img [szImg]="p.imageUrl" [alt]="p.name" /></a>
              <div class="grow">
                <a class="name" [routerLink]="['/products', p.id]">{{ p.name }}</a>
                @if (p.category) { <div class="subtle">{{ p.category }}</div> }
                <div class="price">{{ p.price | currency: 'INR' : 'symbol' : '1.0-2' }}</div>
              </div>
              <div class="acts">
                @if (cart.itemFor(p.id)) {
                  <a routerLink="/cart" class="btn btn-outline btn-sm">In cart</a>
                } @else {
                  <button type="button" class="btn btn-accent btn-sm" (click)="moveToCart(p)" [disabled]="busy() === p.id">
                    <i class="fas fa-cart-plus"></i> Move to cart
                  </button>
                }
                <button type="button" class="icon-btn" (click)="remove(p)" [attr.aria-label]="'Remove ' + p.name + ' from wishlist'"><i class="fas fa-trash-can"></i></button>
              </div>
            </article>
          }
        </section>
        <p class="subtle note"><i class="fas fa-circle-info"></i> Your wishlist is saved in this browser.</p>
      }
    </div>
  `,
  styles: `
    .h { font-size: 1.15rem; }
    .line { display: flex; align-items: center; gap: 16px; padding: 16px 20px; border-bottom: 1px solid var(--border); }
    .line:last-child { border-bottom: 0; }
    .thumb { width: 88px; height: 88px; border: 1px solid var(--border); border-radius: var(--radius-sm); padding: 6px; flex-shrink: 0; }
    .name { color: var(--text); font-weight: 500; }
    .price { margin-top: 4px; }
    .acts { display: flex; align-items: center; gap: 8px; }
    .note { margin-top: 10px; }
    @media (max-width: 560px) { .line { flex-wrap: wrap; } .acts { width: 100%; justify-content: flex-end; } }
  `
})
export class Wishlist {
  protected wishlist = inject(WishlistService);
  protected cart = inject(CartService);
  private actions = inject(ShopActions);
  private toast = inject(ToastService);
  protected busy = signal<number | null>(null);

  async moveToCart(p: Product): Promise<void> {
    this.busy.set(p.id);
    const ok = await this.actions.addToCart(p, 1, true);
    this.busy.set(null);
    if (ok) {
      this.wishlist.remove(p.id);
      this.toast.success(`${p.name} moved to your cart`);
    }
  }

  remove(p: Product): void {
    this.wishlist.remove(p.id);
    this.toast.info(`Removed ${p.name}`);
  }
}
