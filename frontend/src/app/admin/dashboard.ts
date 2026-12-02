import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { STATUS_LABEL, orderTitle, statusTone } from '../core/catalog';
import { ContactMessage, ORDER_STATUSES, Order, Product, UserRecord } from '../core/models';
import { errorMessage } from '../core/toast.service';

@Component({
  selector: 'sz-admin-dashboard',
  imports: [RouterLink, CurrencyPipe, DatePipe],
  template: `
    @if (error()) {
      <div class="alert error"><i class="fas fa-circle-exclamation"></i> {{ error() }} <button type="button" class="link-btn" (click)="load()">Retry</button></div>
    }
    <div class="kpis">
      <a class="card kpi" routerLink="/admin/orders"><i class="fas fa-indian-rupee-sign k1"></i><div><span class="subtle">Revenue (excl. cancelled)</span><strong>{{ revenue() | currency: 'INR' : 'symbol' : '1.0-0' }}</strong></div></a>
      <a class="card kpi" routerLink="/admin/orders"><i class="fas fa-receipt k2"></i><div><span class="subtle">Total orders</span><strong>{{ orders().length }}</strong></div></a>
      <a class="card kpi" routerLink="/admin/orders" [queryParams]="{ status: 'PENDING' }"><i class="fas fa-hourglass-half k3"></i><div><span class="subtle">Awaiting action</span><strong>{{ needsAction() }}</strong></div></a>
      <a class="card kpi" routerLink="/admin/customers"><i class="fas fa-users k4"></i><div><span class="subtle">Customers</span><strong>{{ users().length }}</strong></div></a>
      <a class="card kpi" routerLink="/admin/products"><i class="fas fa-boxes-stacked k5"></i><div><span class="subtle">Products</span><strong>{{ products().length }}</strong></div></a>
    </div>

    <div class="grid">
      <section class="card">
        <div class="card-head"><h2>Recent orders</h2><a routerLink="/admin/orders" class="btn btn-ghost btn-sm">View all</a></div>
        @if (loading()) {
          <div class="card-body"><div class="skeleton" style="height: 160px"></div></div>
        } @else if (!orders().length) {
          <div class="empty"><p>No orders yet. They’ll appear here as customers check out.</p></div>
        } @else {
          <div class="table-wrap">
            <table class="table">
              <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Status</th></tr></thead>
              <tbody>
                @for (o of recent(); track o.id) {
                  <tr>
                    <td><strong>#{{ o.id }}</strong><div class="subtle clip">{{ title(o) }}</div></td>
                    <td>{{ o.user?.name || '—' }}</td>
                    <td>{{ o.orderDate | date: 'd MMM, h:mm a' }}</td>
                    <td>{{ o.totalAmount | currency: 'INR' : 'symbol' : '1.0-2' }}</td>
                    <td><span class="badge" [class]="'badge ' + tone(o.orderStatus)">{{ label[o.orderStatus] }}</span></td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </section>

      <div class="stack">
        <section class="card">
          <div class="card-head"><h2>Orders by status</h2></div>
          <div class="card-body bars">
            @for (s of byStatus(); track s.status) {
              <div class="bar-row">
                <span class="bar-label">{{ label[s.status] }}</span>
                <span class="bar"><span [class]="'fill ' + tone(s.status)" [style.width.%]="s.pct"></span></span>
                <span class="bar-n">{{ s.count }}</span>
              </div>
            }
          </div>
        </section>
        <section class="card">
          <div class="card-head"><h2>Latest messages</h2><a routerLink="/admin/messages" class="btn btn-ghost btn-sm">View all</a></div>
          @for (m of messages().slice(0, 3); track m.id) {
            <div class="msg"><strong>{{ m.subject }}</strong><span class="subtle">{{ m.name }} · {{ m.createdAt | date: 'd MMM' }}</span></div>
          } @empty {
            <div class="empty"><p>No messages yet.</p></div>
          }
        </section>
      </div>
    </div>
  `,
  styles: `
    .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 14px; margin-bottom: 16px; }
    .kpi { display: flex; align-items: center; gap: 14px; padding: 18px; color: var(--text); }
    .kpi:hover { text-decoration: none; box-shadow: var(--shadow); }
    .kpi i { width: 46px; height: 46px; border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 1.15rem; }
    .kpi div { display: flex; flex-direction: column; }
    .kpi strong { font-size: 1.45rem; }
    .k1 { background: var(--success-bg); color: var(--success); }
    .k2 { background: var(--info-bg); color: var(--info); }
    .k3 { background: var(--warning-bg); color: var(--warning); }
    .k4 { background: var(--orange-100); color: var(--orange-600); }
    .k5 { background: #efeafc; color: #6b46c1; }
    .grid { display: grid; grid-template-columns: minmax(0, 2fr) minmax(0, 1fr); gap: 16px; align-items: start; }
    .clip { max-width: 220px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .bars { display: flex; flex-direction: column; gap: 12px; }
    .bar-row { display: grid; grid-template-columns: 100px 1fr 28px; align-items: center; gap: 10px; font-size: 0.88rem; }
    .bar { height: 10px; border-radius: 5px; background: var(--surface-muted); overflow: hidden; }
    .fill { display: block; height: 100%; border-radius: 5px; background: var(--text-subtle); }
    .fill.success { background: var(--success); } .fill.info { background: var(--info); } .fill.warning { background: #e0a100; } .fill.danger { background: var(--danger); }
    .bar-n { text-align: right; font-weight: 600; }
    .msg { display: flex; flex-direction: column; padding: 12px 20px; border-bottom: 1px solid var(--border); }
    .msg:last-child { border-bottom: 0; }
    .empty { padding: 24px; }
    @media (max-width: 1100px) { .grid { grid-template-columns: 1fr; } }
  `
})
export class AdminDashboard {
  private api = inject(ApiService);
  protected orders = signal<Order[]>([]);
  protected users = signal<UserRecord[]>([]);
  protected products = signal<Product[]>([]);
  protected messages = signal<ContactMessage[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);
  protected readonly label = STATUS_LABEL;
  protected readonly tone = statusTone;
  protected readonly title = orderTitle;

  protected revenue = computed(() => this.orders().filter(o => o.orderStatus !== 'CANCELLED').reduce((s, o) => s + (o.totalAmount || 0), 0));
  protected needsAction = computed(() => this.orders().filter(o => o.orderStatus === 'PENDING' || o.orderStatus === 'PROCESSING').length);
  protected recent = computed(() => this.orders().slice(0, 6));
  protected byStatus = computed(() => {
    const total = this.orders().length || 1;
    return ORDER_STATUSES.map(status => {
      const count = this.orders().filter(o => o.orderStatus === status).length;
      return { status, count, pct: (count / total) * 100 };
    });
  });

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [orders, users, products, messages] = await Promise.all([
        firstValueFrom(this.api.getAllOrders()),
        firstValueFrom(this.api.getUsers()),
        firstValueFrom(this.api.getProducts()),
        firstValueFrom(this.api.getContactMessages())
      ]);
      this.orders.set([...orders].sort((a, b) => +new Date(b.orderDate) - +new Date(a.orderDate)));
      this.users.set(users);
      this.products.set(products);
      this.messages.set([...messages].sort((a, b) => +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0)));
    } catch (e) {
      this.error.set(errorMessage(e, 'Some dashboard data could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }
}
