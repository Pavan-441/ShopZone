import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import {
  PAYMENT_LABEL,
  STATUS_LABEL,
  canCancel,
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
import { ToastService, errorMessage } from '../../core/toast.service';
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
  private toast = inject(ToastService);

  protected order = signal<Order | null>(null);
  protected loading = signal(true);
  protected problem = signal<'notfound' | 'forbidden' | 'error' | null>(null);

  protected cancelOpen = signal(false);
  protected cancelReason = signal('');
  protected cancelNote = signal('');
  protected cancelling = signal(false);
  protected cancelError = signal<string | null>(null);
  protected readonly cancelReasons = [
    'Ordered by mistake',
    'Found a better price elsewhere',
    'Delivery is taking too long',
    'Want to change the address or items',
    'Other'
  ];

  protected readonly label = STATUS_LABEL;
  protected readonly paymentLabel = PAYMENT_LABEL;
  protected readonly tone = statusTone;
  protected readonly name = orderItemName;
  protected readonly price = orderItemPrice;
  protected readonly image = orderItemImage;
  protected readonly productId = orderItemProductId;

  protected address = computed(() => splitAddress(this.order()?.shippingAddress ?? ''));
  protected items = computed(() => this.order()?.orderItems ?? []);
  protected count = computed(() => itemCount(this.items()));
  protected cancelled = computed(() => this.order()?.orderStatus === 'CANCELLED');
  protected cancellable = computed(() => {
    const o = this.order();
    return !!o && canCancel(o);
  });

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

  openCancel(): void {
    this.cancelReason.set('');
    this.cancelNote.set('');
    this.cancelError.set(null);
    this.cancelOpen.set(true);
  }

  async confirmCancel(): Promise<void> {
    const o = this.order();
    if (!o || !this.cancelReason()) return;
    const note = this.cancelNote().trim();
    const reason = note ? `${this.cancelReason()}: ${note}` : this.cancelReason();
    this.cancelling.set(true);
    this.cancelError.set(null);
    try {
      const updated = await firstValueFrom(this.api.cancelOrder(o.id, reason.slice(0, 300)));
      this.order.set({ ...o, ...updated, orderItems: updated.orderItems ?? o.orderItems });
      this.cancelOpen.set(false);
      this.toast.success(`Order #${o.id} has been cancelled`);
    } catch (e) {
      this.cancelError.set(errorMessage(e, 'This order couldn’t be cancelled. Please try again or contact us.'));
    } finally {
      this.cancelling.set(false);
    }
  }

  print(): void {
    window.print();
  }
}
