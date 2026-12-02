import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import {
  STATUS_LABEL,
  itemCount,
  orderItemImage,
  orderItemName,
  orderItemPrice,
  orderItemProductId,
  splitAddress,
  statusTone
} from '../../core/catalog';
import { Order, OrderItem } from '../../core/models';
import { ShopActions } from '../../core/shop-actions.service';
import { ProductImage } from '../../shared/product-image';

const FLOW = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED'];

@Component({
  selector: 'sz-order-detail',
  imports: [RouterLink, CurrencyPipe, DatePipe, ProductImage],
  templateUrl: './order-detail.html',
  styleUrl: './order-detail.css'
})
export class OrderDetail {
  readonly id = input.required<string>();
  readonly placed = input<string>();

  private api = inject(ApiService);
  private actions = inject(ShopActions);

  protected order = signal<Order | null>(null);
  protected loading = signal(true);
  protected problem = signal<'notfound' | 'forbidden' | 'error' | null>(null);

  protected readonly label = STATUS_LABEL;
  protected readonly tone = statusTone;
  protected readonly name = orderItemName;
  protected readonly price = orderItemPrice;
  protected readonly image = orderItemImage;
  protected readonly productId = orderItemProductId;

  protected address = computed(() => splitAddress(this.order()?.shippingAddress ?? ''));
  protected items = computed(() => this.order()?.orderItems ?? []);
  protected count = computed(() => itemCount(this.items()));
  protected cancelled = computed(() => this.order()?.orderStatus === 'CANCELLED');

  protected timeline = computed(() => {
    const status = this.order()?.orderStatus ?? 'PENDING';
    const reached = FLOW.indexOf(status);
    const steps = FLOW.map((s, i) => ({ key: s, label: STATUS_LABEL[s], done: !this.cancelled() && i <= reached }));
    if (this.cancelled()) return [{ ...steps[0], done: true }, { key: 'CANCELLED', label: 'Cancelled', done: false }];
    return steps;
  });

  constructor() {
    effect(() => {
      const id = Number(this.id());
      untracked(() => this.load(id));
    });
  }

  async load(id: number): Promise<void> {
    this.loading.set(true);
    this.problem.set(null);
    try {
      this.order.set(await firstValueFrom(this.api.getOrder(id)));
    } catch (e) {
      const status = (e as { status?: number }).status;
      this.problem.set(status === 404 ? 'notfound' : status === 403 ? 'forbidden' : 'error');
    } finally {
      this.loading.set(false);
    }
  }

  buyAgain(item: OrderItem): void {
    const product = item.product;
    if (product) this.actions.addToCart({ ...product, price: Number(product.price) || 0 }, item.quantity);
  }

  print(): void {
    window.print();
  }
}
