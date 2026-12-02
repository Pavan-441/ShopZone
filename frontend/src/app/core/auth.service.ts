import { Injectable, computed, signal } from '@angular/core';
import { LoginResponse } from './api.service';
import { SessionUser } from './models';
import { storage } from './storage';

// Session lives in localStorage under the same keys the backend-facing headers read.
const USER_KEYS = ['isLoggedIn', 'userId', 'userName', 'userEmail', 'cartId'];
const ADMIN_KEYS = ['isAdminLoggedIn', 'adminEmail'];

function readUser(): SessionUser | null {
  if (storage.get('isLoggedIn') !== 'true') return null;
  const id = Number(storage.get('userId'));
  if (!id) return null;
  const cartId = Number(storage.get('cartId'));
  return {
    id,
    name: storage.get('userName') ?? 'Customer',
    email: storage.get('userEmail') ?? '',
    cartId: cartId || undefined
  };
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<SessionUser | null>(readUser());
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly firstName = computed(() => this.user()?.name.split(' ')[0] ?? '');
  readonly adminEmail = signal<string | null>(storage.get('isAdminLoggedIn') === 'true' ? storage.get('adminEmail') : null);
  readonly isAdmin = computed(() => this.adminEmail() !== null);

  startSession(res: LoginResponse, fallbackEmail: string): SessionUser | null {
    const id = res.userId ?? res.id;
    if (!id) return null;
    const user: SessionUser = {
      id,
      name: res.name ?? 'Customer',
      email: res.email ?? fallbackEmail,
      cartId: res.cartId
    };
    storage.remove(...ADMIN_KEYS);
    storage.set('isLoggedIn', 'true');
    storage.set('userId', String(user.id));
    storage.set('userName', user.name);
    storage.set('userEmail', user.email);
    if (user.cartId) storage.set('cartId', String(user.cartId));
    this.adminEmail.set(null);
    this.user.set(user);
    return user;
  }

  updateProfile(name: string, email: string): void {
    const current = this.user();
    if (!current) return;
    storage.set('userName', name);
    storage.set('userEmail', email);
    this.user.set({ ...current, name, email });
  }

  logout(): void {
    storage.remove(...USER_KEYS);
    this.user.set(null);
  }

  startAdminSession(email: string): void {
    storage.remove(...USER_KEYS);
    storage.set('isAdminLoggedIn', 'true');
    storage.set('adminEmail', email);
    this.user.set(null);
    this.adminEmail.set(email);
  }

  logoutAdmin(): void {
    storage.remove(...ADMIN_KEYS);
    this.adminEmail.set(null);
  }
}
