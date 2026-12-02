import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, PLATFORM_ID } from '@angular/core';
import { Router, ActivatedRouteSnapshot, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { adminGuard } from './admin.guard';

describe('adminGuard', () => {
  let router: Router;

  const executeGuard = () =>
    TestBed.runInInjectionContext(() =>
      adminGuard({} as ActivatedRouteSnapshot, { url: '/admin-home' } as RouterStateSnapshot)
    );

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([])
      ]
    });
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should allow access when admin is logged in', () => {
    localStorage.setItem('isAdminLoggedIn', 'true');
    const result = executeGuard();
    expect(result).toBeTrue();
  });

  it('should redirect to /admin when admin is not logged in', () => {
    localStorage.removeItem('isAdminLoggedIn');
    const result = executeGuard();
    expect(result instanceof UrlTree).toBeTrue();
    expect((result as UrlTree).toString()).toBe('/admin');
  });

  it('should redirect to /admin when isAdminLoggedIn is set to false', () => {
    localStorage.setItem('isAdminLoggedIn', 'false');
    const result = executeGuard();
    expect(result instanceof UrlTree).toBeTrue();
    expect((result as UrlTree).toString()).toBe('/admin');
  });

  it('should return true in non-browser (SSR) environment', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        { provide: PLATFORM_ID, useValue: 'server' }
      ]
    });
    const result = executeGuard();
    expect(result).toBeTrue();
  });
});
