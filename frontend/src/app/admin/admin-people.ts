import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { ContactMessage, Order, UserRecord } from '../core/models';
import { errorMessage } from '../core/toast.service';

@Component({
  selector: 'sz-admin-customers',
  imports: [CurrencyPipe, DatePipe],
  template: `
    <section class="card">
      <div class="card-head">
        <input class="input search" type="search" placeholder="Search by name or email" aria-label="Search customers" [value]="query()" (input)="query.set($any($event.target).value)" />
        <span class="subtle">{{ rows().length }} customer{{ rows().length === 1 ? '' : 's' }}</span>
      </div>
      @if (loading()) {
        <div class="card-body"><div class="skeleton" style="height: 220px"></div></div>
      } @else if (error()) {
        <div class="empty"><p>{{ error() }}</p><button type="button" class="btn btn-primary" (click)="load()">Retry</button></div>
      } @else {
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Customer</th><th>Email</th><th>Orders</th><th>Total spent</th><th>Last order</th></tr></thead>
            <tbody>
              @for (r of rows(); track r.user.id) {
                <tr>
                  <td><div class="row"><span class="avatar">{{ r.user.name.charAt(0).toUpperCase() }}</span><div><strong>{{ r.user.name }}</strong><div class="subtle">ID {{ r.user.id }}</div></div></div></td>
                  <td><a [href]="'mailto:' + r.user.email">{{ r.user.email }}</a></td>
                  <td>{{ r.orders }}</td>
                  <td>{{ r.spent | currency: 'INR' : 'symbol' : '1.0-2' }}</td>
                  <td>{{ r.last ? (r.last | date: 'd MMM y') : '—' }}</td>
                </tr>
              } @empty {
                <tr><td colspan="5" class="muted">No customers found.</td></tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>
  `,
  styles: `
    .search { max-width: 320px; min-height: 38px; }
    .avatar { width: 34px; height: 34px; border-radius: 50%; background: var(--orange-100); color: var(--orange-600); font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .empty { padding: 32px; }
  `
})
export class AdminCustomers {
  private api = inject(ApiService);
  protected users = signal<UserRecord[]>([]);
  protected orders = signal<Order[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);
  protected query = signal('');

  protected rows = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.users()
      .filter(u => !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
      .map(user => {
        const mine = this.orders().filter(o => o.user?.id === user.id);
        const spent = mine.filter(o => o.orderStatus !== 'CANCELLED').reduce((s, o) => s + (o.totalAmount || 0), 0);
        const last = mine.map(o => o.orderDate).sort().at(-1);
        return { user, orders: mine.length, spent, last };
      })
      .sort((a, b) => b.spent - a.spent || a.user.name.localeCompare(b.user.name));
  });

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const [users, orders] = await Promise.all([firstValueFrom(this.api.getUsers()), firstValueFrom(this.api.getAllOrders())]);
      this.users.set(users);
      this.orders.set(orders);
    } catch (e) {
      this.error.set(errorMessage(e, 'Customers could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }
}

@Component({
  selector: 'sz-admin-messages',
  imports: [DatePipe],
  template: `
    <section class="card">
      <div class="card-head">
        <input class="input search" type="search" placeholder="Search messages" aria-label="Search messages" [value]="query()" (input)="query.set($any($event.target).value)" />
        <span class="subtle">{{ visible().length }} message{{ visible().length === 1 ? '' : 's' }}</span>
      </div>
      @if (loading()) {
        <div class="card-body"><div class="skeleton" style="height: 220px"></div></div>
      } @else if (error()) {
        <div class="empty"><p>{{ error() }}</p><button type="button" class="btn btn-primary" (click)="load()">Retry</button></div>
      } @else {
        @for (m of visible(); track m.id) {
          <article class="msg">
            <div class="spread wrap">
              <div>
                <h3>{{ m.subject }}</h3>
                <span class="subtle">{{ m.name }} · <a [href]="'mailto:' + m.email">{{ m.email }}</a></span>
              </div>
              <div class="row">
                <span class="subtle">{{ m.createdAt | date: 'd MMM y, h:mm a' }}</span>
                <a class="btn btn-outline btn-sm" [href]="replyLink(m)"><i class="fas fa-reply"></i> Reply</a>
              </div>
            </div>
            <p>{{ m.message }}</p>
          </article>
        } @empty {
          <div class="empty"><div class="empty-icon"><i class="fas fa-inbox"></i></div><p>No messages yet. Messages sent from the Contact page appear here.</p></div>
        }
      }
    </section>
  `,
  styles: `
    .search { max-width: 320px; min-height: 38px; }
    .msg { padding: 16px 20px; border-bottom: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px; }
    .msg:last-child { border-bottom: 0; }
    .msg p { color: var(--text-muted); white-space: pre-line; line-height: 1.6; }
    .wrap { flex-wrap: wrap; align-items: flex-start; }
    .empty { padding: 32px; }
  `
})
export class AdminMessages {
  private api = inject(ApiService);
  protected messages = signal<ContactMessage[]>([]);
  protected loading = signal(true);
  protected error = signal<string | null>(null);
  protected query = signal('');

  protected visible = computed(() => {
    const q = this.query().trim().toLowerCase();
    return this.messages().filter(m => !q || `${m.name} ${m.email} ${m.subject} ${m.message}`.toLowerCase().includes(q));
  });

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const list = await firstValueFrom(this.api.getContactMessages());
      this.messages.set([...list].sort((a, b) => +new Date(b.createdAt ?? 0) - +new Date(a.createdAt ?? 0)));
    } catch (e) {
      this.error.set(errorMessage(e, 'Messages could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  replyLink(m: ContactMessage): string {
    return `mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent('Re: ' + m.subject)}`;
  }
}
