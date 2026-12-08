import { Injectable, computed, signal } from '@angular/core';
import { LoginResponse } from './api.service';
import { SessionUser } from './models';
import { storage } from './storage';

// Sessions live in localStorage under the same keys the backend-facing headers read.
// The customer and admin sessions are independent: signing in to one never signs out the other.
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

function readAdmin(): string | null {
  return storage.get('isAdminLoggedIn') === 'true' ? storage.get('adminEmail') : null;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<SessionUser | null>(readUser());
  readonly isLoggedIn = computed(() => this.user() !== null);
  readonly firstName = computed(() => this.user()?.name.split(' ')[0] ?? '');
  readonly adminEmail = signal<string | null>(readAdmin());
  readonly isAdmin = computed(() => this.adminEmail() !== null);
  // Bumped when a guest does something that needs an account, so the header can draw attention to Login.
  readonly loginPrompt = signal(0);

  constructor() {
    // Keep every open tab in step when another tab logs in or out.
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', e => {
        if (e.key === null || USER_KEYS.includes(e.key)) {
          const next = readUser();
          const current = this.user();
          if (next?.id !== current?.id || next?.name !== current?.name || next?.email !== current?.email) this.user.set(next);
        }
        if (e.key === null || ADMIN_KEYS.includes(e.key)) this.adminEmail.set(readAdmin());
      });
    }
  }

  startSession(res: LoginResponse, fallbackEmail: string): SessionUser | null {
    const id = res.userId ?? res.id;
    if (!id) return null;
    const user: SessionUser = {
      id,
      name: res.name ?? 'Customer',
      email: res.email ?? fallbackEmail,
      cartId: res.cartId
    };
    storage.set('isLoggedIn', 'true');
    storage.set('userId', String(user.id));
    storage.set('userName', user.name);
    storage.set('userEmail', user.email);
    if (user.cartId) storage.set('cartId', String(user.cartId));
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

  promptLogin(): void {
    this.loginPrompt.update(n => n + 1);
  }

  logout(): void {
    storage.remove(...USER_KEYS);
    this.user.set(null);
  }

  startAdminSession(email: string): void {
    storage.set('isAdminLoggedIn', 'true');
    storage.set('adminEmail', email);
    this.adminEmail.set(email);
  }

  logoutAdmin(): void {
    storage.remove(...ADMIN_KEYS);
    this.adminEmail.set(null);
  }
}
