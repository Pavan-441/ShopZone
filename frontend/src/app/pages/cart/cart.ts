import { CurrencyPipe } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CartService, MAX_QTY } from '../../core/cart.service';
import { CartItem } from '../../core/models';
import { ShopActions } from '../../core/shop-actions.service';
import { ToastService, errorMessage } from '../../core/toast.service';
import { WishlistService } from '../../core/wishlist.service';
import { ProductImage } from '../../shared/product-image';

@Component({
  selector: 'sz-cart',
  imports: [RouterLink, CurrencyPipe, ProductImage],
  templateUrl: './cart.html',
  styleUrl: './cart.css'
})
export class Cart {
  protected cart = inject(CartService);
  protected wishlist = inject(WishlistService);
  private actions = inject(ShopActions);
  private toast = inject(ToastService);
  protected busyId = signal<number | null>(null);
  protected readonly max = MAX_QTY;

  constructor() {
    this.cart.refresh();
  }

  async setQty(item: CartItem, qty: number): Promise<void> {
    await this.run(item, () => this.cart.setQuantity(item, qty), 'Could not update the quantity.');
  }

  async remove(item: CartItem): Promise<void> {
    const ok = await this.run(item, () => this.cart.remove(item), 'Could not remove this item.');
    if (ok) {
      this.toast.success(`Removed ${item.products.name}`, {
        label: 'Undo',
        run: () => this.actions.addToCart(item.products, item.quantity, true)
      });
    }
  }

  async saveForLater(item: CartItem): Promise<void> {
    const ok = await this.run(item, () => this.cart.remove(item), 'Could not move this item.');
    if (ok) {
      this.wishlist.add(item.products);
      this.toast.success(`${item.products.name} moved to your wishlist`);
    }
  }

  private async run(item: CartItem, op: () => Promise<void>, failure: string): Promise<boolean> {
    this.busyId.set(item.id);
    try {
      await op();
      return true;
    } catch (e) {
      this.toast.error(errorMessage(e, failure));
      return false;
    } finally {
      this.busyId.set(null);
    }
  }
}
