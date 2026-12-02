import { Component, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'sz-admin-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="shell">
      <aside class="side" [class.open]="navOpen()">
        <a routerLink="/admin" class="brand">Shop<b>Zone</b> <span>Admin</span></a>
        <nav>
          <a routerLink="/admin" [routerLinkActiveOptions]="{ exact: true }" routerLinkActive="active"><i class="fas fa-gauge"></i> Dashboard</a>
          <a routerLink="/admin/orders" routerLinkActive="active"><i class="fas fa-receipt"></i> Orders</a>
          <a routerLink="/admin/products" routerLinkActive="active"><i class="fas fa-boxes-stacked"></i> Products</a>
          <a routerLink="/admin/customers" routerLinkActive="active"><i class="fas fa-users"></i> Customers</a>
          <a routerLink="/admin/messages" routerLinkActive="active"><i class="fas fa-inbox"></i> Messages</a>
        </nav>
        <div class="side-foot">
          <a routerLink="/" target="_blank"><i class="fas fa-store"></i> View store</a>
          <button type="button" (click)="logout()"><i class="fas fa-arrow-right-from-bracket"></i> Logout</button>
        </div>
      </aside>
      @if (navOpen()) { <div class="scrim" (click)="navOpen.set(false)"></div> }

      <div class="main">
        <header class="top">
          <button type="button" class="icon-btn menu-btn" (click)="navOpen.set(true)" aria-label="Open navigation"><i class="fas fa-bars"></i></button>
          <h1>{{ title() }}</h1>
          <span class="who"><i class="far fa-circle-user"></i> {{ auth.adminEmail() }}</span>
        </header>
        <div class="content"><router-outlet /></div>
      </div>
    </div>
  `,
  styles: `
    .shell { display: grid; grid-template-columns: 240px 1fr; min-height: 100vh; }
    .side { background: var(--navy-950); color: #c9d1e3; display: flex; flex-direction: column; position: sticky; top: 0; height: 100vh; z-index: 50; }
    .brand { padding: 20px; font-size: 1.3rem; font-weight: 700; color: #fff; border-bottom: 1px solid #1c2a52; }
    .brand:hover { text-decoration: none; }
    .brand b { color: var(--orange-500); }
    .brand span { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.1em; color: #8d99b8; margin-left: 4px; }
    nav, .side-foot { display: flex; flex-direction: column; padding: 12px 10px; gap: 2px; }
    nav { flex: 1; }
    .side-foot { border-top: 1px solid #1c2a52; }
    nav a, .side-foot a, .side-foot button {
      display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-radius: var(--radius-sm);
      color: #c9d1e3; background: none; border: 0; font-size: 0.92rem; cursor: pointer; text-align: left;
    }
    nav a:hover, .side-foot a:hover, .side-foot button:hover { background: #16234a; color: #fff; text-decoration: none; }
    nav a.active { background: var(--orange-500); color: #fff; font-weight: 600; }
    nav i, .side-foot i { width: 18px; text-align: center; }
    .main { min-width: 0; display: flex; flex-direction: column; }
    .top { display: flex; align-items: center; gap: 12px; background: #fff; border-bottom: 1px solid var(--border); padding: 0 24px; height: 60px; position: sticky; top: 0; z-index: 40; }
    .top h1 { font-size: 1.15rem; flex: 1; }
    .who { color: var(--text-muted); font-size: 0.88rem; }
    .content { padding: 24px; }
    .menu-btn, .scrim { display: none; }
    @media (max-width: 900px) {
      .shell { grid-template-columns: 1fr; }
      .side { position: fixed; left: 0; top: 0; width: 250px; transform: translateX(-100%); transition: transform 0.2s; }
      .side.open { transform: none; }
      .scrim { display: block; position: fixed; inset: 0; background: rgba(10, 20, 48, 0.5); z-index: 45; }
      .menu-btn { display: inline-flex; }
      .who { display: none; }
      .content { padding: 14px; }
    }
  `
})
export class AdminLayout {
  protected auth = inject(AuthService);
  private router = inject(Router);
  protected navOpen = signal(false);

  protected title = toSignal(
    this.router.events.pipe(
      filter(e => e instanceof NavigationEnd),
      map(() => {
        this.navOpen.set(false);
        return this.currentTitle();
      })
    ),
    { initialValue: this.currentTitle() }
  );

  private currentTitle(): string {
    let r = this.router.routerState.snapshot.root;
    while (r.firstChild) r = r.firstChild;
    return r.data?.['title'] ?? 'Dashboard';
  }

  logout(): void {
    this.auth.logoutAdmin();
    this.router.navigate(['/admin/login']);
  }
}
