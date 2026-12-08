import { Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from './auth.service';
import { CartService } from './cart.service';
import { Product } from './models';
import { ToastService, errorMessage } from './toast.service';
import { WishlistService } from './wishlist.service';

// Cart and wishlist actions shared by every product card and page, including the logged-out flow.
@Injectable({ providedIn: 'root' })
export class ShopActions {
  private auth = inject(AuthService);
  private cart = inject(CartService);
  private wishlist = inject(WishlistService);
  private toast = inject(ToastService);
  private router = inject(Router);

  async addToCart(product: Product, quantity = 1, quiet = false): Promise<boolean> {
    try {
      await this.cart.add(product, quantity);
      if (!quiet && !this.auth.isLoggedIn()) {
        // Guests stay on the page; the item waits in this browser and moves to their account on login.
        this.auth.promptLogin();
        this.toast.success(`${product.name} added to cart. Log in to place your order.`, {
          label: 'Login',
          run: () => this.router.navigate(['/login'], { queryParams: { returnUrl: '/cart' } })
        });
      } else if (!quiet) {
        this.toast.success(`${product.name} added to cart`, {
          label: 'View cart',
          run: () => this.router.navigate(['/cart'])
        });
      }
      return true;
    } catch (e) {
      this.toast.error(errorMessage(e, 'Could not add this item to your cart.'));
      return false;
    }
  }

  async buyNow(product: Product, quantity = 1): Promise<void> {
    if (!this.cart.itemFor(product.id) && !(await this.addToCart(product, quantity, true))) return;
    if (!this.auth.isLoggedIn()) this.toast.info('Log in to place your order. Your cart is saved.');
    this.router.navigate(['/checkout']);
  }

  toggleWishlist(product: Product): void {
    if (!this.requireLogin('Log in to save items to your wishlist')) return;
    const saved = this.wishlist.toggle(product);
    if (saved) {
      this.toast.success('Saved to your wishlist', { label: 'View', run: () => this.router.navigate(['/wishlist']) });
    } else {
      this.toast.info('Removed from your wishlist');
    }
  }

  private requireLogin(reason: string): boolean {
    if (this.auth.isLoggedIn()) return true;
    this.toast.info(reason);
    this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
    return false;
  }
}
