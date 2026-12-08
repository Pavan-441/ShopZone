import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { ApiService } from './api.service';
import { AuthService } from './auth.service';
import { AddressFields, AddressInput, SavedAddress } from './models';
import { storage } from './storage';

export const MAX_ADDRESSES = 10;

@Injectable({ providedIn: 'root' })
export class AddressService {
  private api = inject(ApiService);
  private auth = inject(AuthService);

  readonly addresses = signal<SavedAddress[]>([]);
  readonly loaded = signal(false);
  readonly error = signal<string | null>(null);
  readonly defaultAddress = computed(() => this.addresses().find(a => a.defaultAddress) ?? this.addresses()[0] ?? null);
  readonly canAdd = computed(() => this.addresses().length < MAX_ADDRESSES);

  constructor() {
    effect(() => {
      const user = this.auth.user();
      untracked(() => {
        this.addresses.set([]);
        this.loaded.set(false);
        if (user && typeof window !== 'undefined') this.load();
      });
    });
  }

  async load(): Promise<void> {
    const user = this.auth.user();
    if (!user) return;
    this.error.set(null);
    try {
      let list = await firstValueFrom(this.api.getAddresses(user.id));
      if (!list.length) list = await this.importLegacy(user.id);
      this.addresses.set(this.sorted(list));
    } catch {
      this.error.set('Your saved addresses couldn’t be loaded.');
    } finally {
      this.loaded.set(true);
    }
  }

  async add(address: AddressInput): Promise<SavedAddress> {
    const user = this.auth.user();
    if (!user) throw new Error('NOT_LOGGED_IN');
    const created = await firstValueFrom(this.api.createAddress(user.id, address));
    await this.load();
    return created;
  }

  async update(id: number, address: AddressInput): Promise<SavedAddress> {
    const updated = await firstValueFrom(this.api.updateAddress(id, address));
    await this.load();
    return updated;
  }

  async makeDefault(id: number): Promise<void> {
    await firstValueFrom(this.api.setDefaultAddress(id));
    await this.load();
  }

  async remove(id: number): Promise<void> {
    await firstValueFrom(this.api.deleteAddress(id));
    await this.load();
  }

  private sorted(list: SavedAddress[]): SavedAddress[] {
    return [...list].sort((a, b) => Number(b.defaultAddress) - Number(a.defaultAddress) || a.id - b.id);
  }

  // Earlier versions kept one address per user in localStorage; move it to the account once.
  private async importLegacy(userId: number): Promise<SavedAddress[]> {
    const key = `address_${userId}`;
    const legacy = storage.getJson<AddressFields | null>(key, null);
    if (!legacy) return [];
    try {
      const created = await firstValueFrom(this.api.createAddress(userId, { ...legacy, makeDefault: true }));
      storage.remove(key);
      return [created];
    } catch {
      return [];
    }
  }
}
