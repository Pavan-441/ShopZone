import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { PAYMENT_LABEL, STATUS_LABEL, itemCount, orderItemName, orderItemPrice, splitAddress, statusTone } from '../core/catalog';
import { ORDER_STATUSES, Order, OrderStatus } from '../core/models';
import { ToastService, errorMessage } from '../core/toast.service';

const FLOW: OrderStatus[] = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED'];
const FINAL_STATUSES: OrderStatus[] = ['DELIVERED', 'CANCELLED'];

@Component({
  selector: 'sz-admin-orders',
  imports: [CurrencyPipe, DatePipe],
  template: `
    <section class="card">
      <div class="card-head toolbar">
        <div class="tabs">
          @for (t of tabs; track t) {
            <button type="button" class="tab" [class.active]="status() === t" (click)="status.set(t)">
              {{ t === 'ALL' ? 'All' : label[t] }} <span class="n">{{ countFor(t) }}</span>
            </button>
          }
        </div>
        <input class="input search" type="search" placeholder="Search order #, customer or product" aria-label="Search orders" [value]="query()" (input)="query.set($any($event.target).value)" />
      </div>

      @if (loading()) {
        <div class="card-body"><div class="skeleton" style="height: 220px"></div></div>
      } @else if (error()) {
        <div class="empty"><p>{{ error() }}</p><button type="button" class="btn btn-primary" (click)="load()">Retry</button></div>
      } @else if (!visible().length) {
        <div class="empty"><div class="empty-icon"><i class="fas fa-receipt"></i></div><p>No orders match these filters.</p></div>
      } @else {
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th></th><th>Order</th><th>Customer</th><th>Placed</th><th>Items</th><th>Total</th><th>Payment</th><th>Fulfilment status</th></tr></thead>
            <tbody>
              @for (o of visible(); track o.id) {
                <tr [class.open]="expanded() === o.id">
                  <td><button type="button" class="icon-btn sm" (click)="toggle(o.id)" [attr.aria-expanded]="expanded() === o.id" aria-label="Show order details"><i class="fas" [class]="expanded() === o.id ? 'fas fa-chevron-up' : 'fas fa-chevron-down'"></i></button></td>
                  <td><strong>#{{ o.id }}</strong></td>
                  <td>{{ o.user?.name || '—' }}<div class="subtle">{{ o.user?.email }}</div></td>
                  <td>{{ o.orderDate | date: 'd MMM y, h:mm a' }}</td>
                  <td>{{ count(o) }}</td>
                  <td><strong>{{ o.totalAmount | currency: 'INR' : 'symbol' : '1.0-2' }}</strong></td>
                  <td>
                    <div>{{ o.paymentMethod === 'COD' ? 'COD' : 'Online' }}</div>
                    @if (o.orderStatus === 'CANCELLED' && o.paymentStatus === 'PENDING') {
                      <span class="badge neutral">Not collected</span>
                    } @else {
                      <span class="badge" [class]="'badge ' + tone(o.paymentStatus)">{{ paymentLabel[o.paymentStatus] || o.paymentStatus }}</span>
                    }
                  </td>
                  <td>
                    @if (isFinal(o)) {
                      <span class="badge final" [class]="'badge final ' + tone(o.orderStatus)" title="Delivered and cancelled orders can't be changed"><i class="fas fa-lock"></i> {{ label[o.orderStatus] }}</span>
                    } @else {
                      <select class="select status" [class]="'select status ' + tone(o.orderStatus)" [disabled]="saving() === o.id" (change)="setStatus(o, $any($event.target))" [attr.aria-label]="'Status for order ' + o.id">
                        @for (s of nextStatuses(o); track s) { <option [value]="s" [selected]="s === o.orderStatus">{{ label[s] }}</option> }
                      </select>
                    }
                  </td>
                </tr>
                @if (expanded() === o.id) {
                  <tr class="details">
                    <td></td>
                    <td colspan="7">
                      <div class="detail-grid">
                        <div>
                          <h4>Items</h4>
                          @for (i of o.orderItems ?? []; track $index) {
                            <div class="spread item"><span>{{ name(i) }} × {{ i.quantity }}</span><span>{{ price(i) * i.quantity | currency: 'INR' : 'symbol' : '1.0-2' }}</span></div>
                          }
                        </div>
                        <div>
                          <h4>Ship to</h4>
                          @let a = address(o);
                          @if (a.recipient) { <strong>{{ a.recipient }}</strong><br /> }
                          {{ a.address }}<br />
                          <span class="muted"><i class="fas fa-phone"></i> {{ o.contactPhone }}</span>
                        </div>
                        <div>
                          <h4>Payment</h4>
                          {{ o.paymentMethod === 'COD' ? 'Cash on delivery' : 'Razorpay' }}
                          @if (o.paymentId) { <div class="subtle mono">{{ o.paymentId }}</div> }
                          @if (o.paymentMethod === 'COD' && o.orderStatus !== 'CANCELLED') { <div class="subtle">Marked paid automatically when delivered.</div> }
                          @if (o.paymentStatus === 'REFUND_PENDING') { <div class="refund">Refund of {{ o.totalAmount | currency: 'INR' : 'symbol' : '1.0-2' }} to be issued</div> }
                        </div>
                        @if (o.orderStatus === 'CANCELLED') {
                          <div class="span-all cancel-info">
                            <i class="fas fa-ban"></i>
                            Cancelled{{ o.cancelledAt ? ' on ' + (o.cancelledAt | date: 'd MMM y, h:mm a') : '' }}{{ o.cancellationReason ? ' · ' + o.cancellationReason : '' }}
                          </div>
                        }
                      </div>
                    </td>
                  </tr>
                }
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styles: `
    .toolbar { flex-wrap: wrap; padding-bottom: 0; align-items: flex-end; }
    .tabs { border-bottom: 0; }
    .n { margin-left: 4px; font-size: 0.75rem; background: var(--surface-muted); border-radius: 999px; padding: 1px 7px; color: var(--text-muted); }
    .search { max-width: 300px; min-height: 38px; margin-bottom: 10px; }
    .icon-btn.sm { width: 30px; height: 30px; font-size: 0.75rem; }
    .status { min-height: 34px; padding: 4px 8px; font-size: 0.85rem; font-weight: 600; width: 150px; }
    .final { gap: 6px; font-size: 0.82rem; padding: 6px 10px; }
    .status.success { color: var(--success); } .status.info { color: var(--info); } .status.warning { color: var(--warning); } .status.danger { color: var(--danger); }
    tr.open td { background: var(--surface-muted); }
    .details td { background: var(--surface-muted); padding-top: 0; }
    .detail-grid { display: grid; grid-template-columns: 2fr 1.5fr 1fr; gap: 24px; font-size: 0.88rem; }
    .detail-grid h4 { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--text-subtle); margin-bottom: 6px; }
    .item { padding: 3px 0; }
    .mono { font-family: ui-monospace, monospace; word-break: break-all; }
    .refund { color: var(--warning); font-weight: 600; margin-top: 4px; }
    .span-all { grid-column: 1 / -1; }
    .cancel-info { color: var(--danger); background: var(--danger-bg); padding: 8px 12px; border-radius: var(--radius-sm); }
    .empty { padding: 32px; }
    @media (max-width: 900px) { .detail-grid { grid-template-columns: 1fr; } .search { max-width: none; } }
  `
})
export class AdminOrders {
  readonly statusParam = input<string>(undefined, { alias: 'status' });

  private api = inject(ApiService);
  private toast = inject(ToastService);
  protected orders = signal<Order[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);
  protected status = signal<'ALL' | OrderStatus>('ALL');
  protected query = signal('');
  protected expanded = signal<number | null>(null);
  protected saving = signal<number | null>(null);

  protected readonly tabs: ('ALL' | OrderStatus)[] = ['ALL', ...ORDER_STATUSES];
  protected readonly label = STATUS_LABEL;
  protected readonly paymentLabel = PAYMENT_LABEL;
  protected readonly tone = statusTone;
  protected readonly name = orderItemName;
  protected readonly price = orderItemPrice;
  protected readonly address = (o: Order) => splitAddress(o.shippingAddress);
  protected readonly count = (o: Order) => itemCount(o.orderItems ?? []);

  protected visible = computed(() => {
    const q = this.query().trim().toLowerCase().replace('#', '');
    return this.orders().filter(o => {
      if (this.status() !== 'ALL' && o.orderStatus !== this.status()) return false;
      if (!q) return true;
      return (
        String(o.id) === q ||
        (o.user?.name ?? '').toLowerCase().includes(q) ||
        (o.user?.email ?? '').toLowerCase().includes(q) ||
        (o.orderItems ?? []).some(i => orderItemName(i).toLowerCase().includes(q))
      );
    });
  });

  constructor() {
    effect(() => {
      const s = this.statusParam()?.toUpperCase() as OrderStatus | undefined;
      if (s && ORDER_STATUSES.includes(s)) this.status.set(s);
    });
    this.load();
  }

  countFor(t: 'ALL' | OrderStatus): number {
    return t === 'ALL' ? this.orders().length : this.orders().filter(o => o.orderStatus === t).length;
  }

  isFinal(o: Order): boolean {
    return FINAL_STATUSES.includes(o.orderStatus);
  }

  // Orders only move forward (or get cancelled); delivered and cancelled are final.
  nextStatuses(o: Order): OrderStatus[] {
    const at = FLOW.indexOf(o.orderStatus);
    return [...FLOW.slice(Math.max(at, 0)), 'CANCELLED'];
  }

  toggle(id: number): void {
    this.expanded.set(this.expanded() === id ? null : id);
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const list = await firstValueFrom(this.api.getAllOrders());
      this.orders.set([...list].sort((a, b) => +new Date(b.orderDate) - +new Date(a.orderDate)));
    } catch (e) {
      this.error.set(errorMessage(e, 'Orders could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  async setStatus(order: Order, select: HTMLSelectElement): Promise<void> {
    const status = select.value as OrderStatus;
    if (status === order.orderStatus) return;
    this.saving.set(order.id);
    try {
      const updated = await firstValueFrom(this.api.updateOrderStatus(order.id, status));
      this.orders.update(list => list.map(o => (o.id === order.id ? { ...o, ...updated, orderItems: updated.orderItems ?? o.orderItems } : o)));
      this.toast.success(`Order #${order.id} marked ${STATUS_LABEL[status].toLowerCase()}`);
    } catch (e) {
      select.value = order.orderStatus;
      this.toast.error(errorMessage(e, 'Status could not be updated.'));
    } finally {
      this.saving.set(null);
    }
  }
}
