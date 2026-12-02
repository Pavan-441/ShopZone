import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { STATUS_LABEL, itemCount, orderItemImage, orderItemName, orderTitle, statusTone } from '../../core/catalog';
import { Order } from '../../core/models';
import { errorMessage } from '../../core/toast.service';
import { ProductImage } from '../../shared/product-image';

type Filter = 'ALL' | 'ACTIVE' | 'DELIVERED' | 'CANCELLED';

@Component({
  selector: 'sz-orders',
  imports: [RouterLink, CurrencyPipe, DatePipe, ProductImage],
  templateUrl: './orders.html',
  styleUrl: './orders.css'
})
export class Orders {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  protected orders = signal<Order[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);
  protected filter = signal<Filter>('ALL');
  protected query = signal('');

  protected readonly filters: { key: Filter; label: string }[] = [
    { key: 'ALL', label: 'All orders' },
    { key: 'ACTIVE', label: 'In progress' },
    { key: 'DELIVERED', label: 'Delivered' },
    { key: 'CANCELLED', label: 'Cancelled' }
  ];
  protected readonly label = STATUS_LABEL;
  protected readonly tone = statusTone;
  protected readonly title = orderTitle;
  protected readonly itemName = orderItemName;
  protected readonly itemImage = orderItemImage;
  protected readonly count = (o: Order) => itemCount(o.orderItems ?? []);

  protected visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.orders().filter(o => {
      const s = o.orderStatus?.toUpperCase();
      if (this.filter() === 'ACTIVE' && !['PENDING', 'PROCESSING', 'SHIPPED'].includes(s)) return false;
      if (this.filter() === 'DELIVERED' && s !== 'DELIVERED') return false;
      if (this.filter() === 'CANCELLED' && s !== 'CANCELLED') return false;
      if (!q) return true;
      return String(o.id).includes(q.replace('#', '')) || (o.orderItems ?? []).some(i => orderItemName(i).toLowerCase().includes(q));
    });
  });

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    const user = this.auth.user();
    if (!user) return;
    this.loading.set(true);
    this.error.set(null);
    try {
      const list = await firstValueFrom(this.api.getUserOrders(user.id));
      this.orders.set([...(list ?? [])].sort((a, b) => +new Date(b.orderDate) - +new Date(a.orderDate)));
    } catch (e) {
      this.error.set(errorMessage(e, 'We couldn’t load your orders.'));
    } finally {
      this.loading.set(false);
    }
  }
}
