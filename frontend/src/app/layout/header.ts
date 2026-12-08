import { CurrencyPipe } from '@angular/common';
import { Component, ElementRef, HostListener, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from '../core/auth.service';
import { CartService } from '../core/cart.service';
import { categoryIcon, filterProducts } from '../core/catalog';
import { CatalogService } from '../core/catalog.service';
import { Product } from '../core/models';
import { ToastService } from '../core/toast.service';
import { WishlistService } from '../core/wishlist.service';
import { ProductImage } from '../shared/product-image';

@Component({
  selector: 'sz-header',
  imports: [RouterLink, RouterLinkActive, CurrencyPipe, ProductImage],
  templateUrl: './header.html',
  styleUrl: './header.css'
})
export class Header {
  protected auth = inject(AuthService);
  protected cart = inject(CartService);
  protected wishlist = inject(WishlistService);
  protected catalog = inject(CatalogService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private host = inject(ElementRef<HTMLElement>);

  protected query = signal('');
  protected suggestOpen = signal(false);
  protected activeIndex = signal(-1);
  protected menuOpen = signal(false);
  protected drawerOpen = signal(false);
  protected readonly categoryIcon = categoryIcon;
  protected nudge = signal(false);
  private nudgeTimer: ReturnType<typeof setTimeout> | undefined;

  private url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map(e => e.urlAfterRedirects)
    ),
    { initialValue: this.router.url }
  );

  protected currentCategory = computed(() => {
    const tree = this.router.parseUrl(this.url());
    return tree.root.children['primary']?.segments[0]?.path === 'products' ? tree.queryParams['category'] ?? null : undefined;
  });

  // Send people back to the page they were on, never to the login or signup page itself.
  protected loginReturnUrl = computed(() => (/^\/(login|signup)/.test(this.url()) ? '/' : this.url()));

  protected suggestions = computed<Product[]>(() => {
    const q = this.query().trim();
    return q.length < 2 ? [] : filterProducts(this.catalog.products(), { q }).slice(0, 6);
  });

  constructor() {
    if (typeof window !== 'undefined') this.catalog.load();
    // Highlight Login for a few seconds after a guest adds something to the cart.
    effect(() => {
      if (!this.auth.loginPrompt()) return;
      this.nudge.set(true);
      clearTimeout(this.nudgeTimer);
      this.nudgeTimer = setTimeout(() => this.nudge.set(false), 6000);
    });
    // Keep the search box in sync with the current results page and close menus on navigation.
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd)).subscribe(e => {
      const params = this.router.parseUrl(e.urlAfterRedirects).queryParams;
      this.query.set(e.urlAfterRedirects.startsWith('/products?') || e.urlAfterRedirects === '/products' ? params['q'] ?? '' : '');
      this.closeAll();
    });
  }

  onInput(value: string): void {
    this.query.set(value);
    this.suggestOpen.set(true);
    this.activeIndex.set(-1);
  }

  onKeydown(event: KeyboardEvent): void {
    const list = this.suggestions();
    if (event.key === 'ArrowDown' && list.length) {
      event.preventDefault();
      this.suggestOpen.set(true);
      this.activeIndex.set((this.activeIndex() + 1) % list.length);
    } else if (event.key === 'ArrowUp' && list.length) {
      event.preventDefault();
      this.activeIndex.set((this.activeIndex() - 1 + list.length) % list.length);
    } else if (event.key === 'Escape') {
      this.suggestOpen.set(false);
    }
  }

  search(event?: Event): void {
    event?.preventDefault();
    const active = this.suggestions()[this.activeIndex()];
    if (this.suggestOpen() && active) {
      this.openProduct(active);
      return;
    }
    const q = this.query().trim();
    this.suggestOpen.set(false);
    this.router.navigate(['/products'], { queryParams: q ? { q } : {} });
  }

  openProduct(p: Product): void {
    this.suggestOpen.set(false);
    this.router.navigate(['/products', p.id]);
  }

  logout(): void {
    this.auth.logout();
    this.closeAll();
    this.toast.info('You have been logged out');
    this.router.navigate(['/']);
  }

  closeAll(): void {
    this.suggestOpen.set(false);
    this.menuOpen.set(false);
    this.drawerOpen.set(false);
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const el = this.host.nativeElement as HTMLElement;
    if (!el.querySelector('.search')?.contains(event.target as Node)) this.suggestOpen.set(false);
    if (!el.querySelector('.account')?.contains(event.target as Node)) this.menuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeAll();
  }
}
