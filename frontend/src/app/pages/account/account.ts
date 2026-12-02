import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CartService } from '../../core/cart.service';
import { Address } from '../../core/models';
import { storage } from '../../core/storage';
import { ToastService, errorMessage } from '../../core/toast.service';
import { WishlistService } from '../../core/wishlist.service';

function matchPasswords(group: AbstractControl): ValidationErrors | null {
  return group.get('next')?.value === group.get('confirm')?.value ? null : { mismatch: true };
}

@Component({
  selector: 'sz-account',
  imports: [RouterLink, ReactiveFormsModule],
  templateUrl: './account.html',
  styleUrl: './account.css'
})
export class Account {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private router = inject(Router);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  protected cart = inject(CartService);
  protected wishlist = inject(WishlistService);

  protected editing = signal(false);
  protected savingProfile = signal(false);
  protected savingPassword = signal(false);
  protected passwordError = signal<string | null>(null);
  protected address = signal<Address | null>(null);

  protected profile = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(50)]],
    email: ['', [Validators.required, Validators.email]]
  });

  protected password = this.fb.nonNullable.group(
    {
      current: ['', Validators.required],
      next: ['', [Validators.required, Validators.minLength(6)]],
      confirm: ['', Validators.required]
    },
    { validators: matchPasswords }
  );

  constructor() {
    const user = this.auth.user();
    if (user) {
      this.profile.setValue({ name: user.name, email: user.email });
      this.address.set(storage.getJson<Address | null>(`address_${user.id}`, null));
    }
  }

  startEdit(): void {
    const user = this.auth.user();
    if (user) this.profile.setValue({ name: user.name, email: user.email });
    this.editing.set(true);
  }

  async saveProfile(): Promise<void> {
    const user = this.auth.user();
    if (!user) return;
    if (this.profile.invalid) {
      this.profile.markAllAsTouched();
      return;
    }
    const { name, email } = this.profile.getRawValue();
    this.savingProfile.set(true);
    try {
      const result = await firstValueFrom(this.api.updateUser(user.id, { name: name.trim(), email: email.trim() }));
      if (!/updated/i.test(result)) throw { error: result };
      this.auth.updateProfile(name.trim(), email.trim());
      this.editing.set(false);
      this.toast.success('Profile updated');
    } catch (e) {
      this.toast.error(errorMessage(e, 'Could not update your profile. That email may already be in use.'));
    } finally {
      this.savingProfile.set(false);
    }
  }

  // The backend's update endpoint doesn't check the old password, so verify it by logging in first.
  async changePassword(): Promise<void> {
    const user = this.auth.user();
    if (!user) return;
    if (this.password.invalid) {
      this.password.markAllAsTouched();
      return;
    }
    const { current, next } = this.password.getRawValue();
    this.passwordError.set(null);
    this.savingPassword.set(true);
    try {
      try {
        await firstValueFrom(this.api.login({ email: user.email, password: current }));
      } catch {
        this.passwordError.set('Your current password is incorrect.');
        return;
      }
      await firstValueFrom(this.api.updateUser(user.id, { name: user.name, email: user.email, password: next }));
      this.password.reset();
      this.toast.success('Password changed');
    } catch (e) {
      this.passwordError.set(errorMessage(e, 'Could not change your password.'));
    } finally {
      this.savingPassword.set(false);
    }
  }

  removeAddress(): void {
    const user = this.auth.user();
    if (!user) return;
    storage.remove(`address_${user.id}`);
    this.address.set(null);
    this.toast.info('Saved address removed');
  }

  logout(): void {
    this.auth.logout();
    this.toast.info('You have been logged out');
    this.router.navigate(['/']);
  }

  invalid(form: 'profile' | 'password', name: string): boolean {
    const group: AbstractControl = form === 'profile' ? this.profile : this.password;
    const c = group.get(name);
    return !!c && c.invalid && c.touched;
  }
}
