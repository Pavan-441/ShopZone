import { ApplicationRef, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { safeReturnUrl } from '../pages/auth/login';
import { AuthService } from './auth.service';
import { adminGuard, authGuard, guestGuard } from './guards';
import { WishlistService } from './wishlist.service';

const tea = { id: 7, name: 'Tea', price: 140, category: 'Drinks' };
const milk = { id: 2, name: 'Milk', price: 9 };

describe('WishlistService', () => {
  let auth: AuthService;
  let wishlist: WishlistService;
  const flush = () => TestBed.inject(ApplicationRef).tick();

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection()] });
    auth = TestBed.inject(AuthService);
    wishlist = TestBed.inject(WishlistService);
  });

  afterEach(() => localStorage.clear());

  it('keeps a separate saved list per user', () => {
    auth.startSession({ userId: 1, name: 'A' }, 'a@example.test');
    flush();
    wishlist.toggle(tea);
    wishlist.toggle(milk);
    expect(wishlist.items().map(p => p.id)).toEqual([2, 7]);

    auth.startSession({ userId: 2, name: 'B' }, 'b@example.test');
    flush();
    expect(wishlist.count()).toBe(0);

    auth.startSession({ userId: 1, name: 'A' }, 'a@example.test');
    flush();
    expect(wishlist.has(7)).toBeTrue();
  });

  it('toggles items off and reports the new state', () => {
    auth.startSession({ userId: 1, name: 'A' }, 'a@example.test');
    flush();
    expect(wishlist.toggle(tea)).toBeTrue();
    expect(wishlist.toggle(tea)).toBeFalse();
    expect(wishlist.has(7)).toBeFalse();
  });

  it('is empty after logout', () => {
    auth.startSession({ userId: 1, name: 'A' }, 'a@example.test');
    flush();
    wishlist.add(tea);
    auth.logout();
    flush();
    expect(wishlist.items()).toEqual([]);
  });
});

describe('route guards', () => {
  const route = {} as ActivatedRouteSnapshot;
  const state = (url: string) => ({ url }) as RouterStateSnapshot;
  const run = (guard: typeof authGuard, url = '/orders/5') => TestBed.runInInjectionContext(() => guard(route, state(url)));

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideZonelessChangeDetection(), provideRouter([])] });
  });

  afterEach(() => localStorage.clear());

  it('sends logged-out shoppers to login with a return URL', () => {
    const result = run(authGuard) as UrlTree;
    expect(TestBed.inject(Router).serializeUrl(result)).toBe('/login?returnUrl=%2Forders%2F5');
  });

  it('lets logged-in shoppers through and keeps them off the login page', () => {
    TestBed.inject(AuthService).startSession({ userId: 3, name: 'C' }, 'c@example.test');
    expect(run(authGuard)).toBeTrue();
    expect(TestBed.inject(Router).serializeUrl(run(guestGuard) as UrlTree)).toBe('/');
  });

  it('requires an admin session for the admin area', () => {
    expect(TestBed.inject(Router).serializeUrl(run(adminGuard) as UrlTree)).toBe('/admin/login');
    TestBed.inject(AuthService).startAdminSession('admin@example.test');
    expect(run(adminGuard)).toBeTrue();
  });
});

describe('safeReturnUrl', () => {
  it('only follows same-site paths', () => {
    expect(safeReturnUrl('/orders/5')).toBe('/orders/5');
    expect(safeReturnUrl('https://evil.example')).toBe('/');
    expect(safeReturnUrl('//evil.example')).toBe('/');
    expect(safeReturnUrl('/login?returnUrl=/x')).toBe('/');
    expect(safeReturnUrl(undefined)).toBe('/');
  });
});
