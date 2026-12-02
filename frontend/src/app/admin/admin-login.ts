import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { AuthService } from '../core/auth.service';
import { errorMessage } from '../core/toast.service';

@Component({
  selector: 'sz-admin-login',
  imports: [RouterLink, ReactiveFormsModule],
  template: `
    <div class="wrap">
      <form class="card box" [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <div class="brand">Shop<b>Zone</b> <span>Admin</span></div>
        <h1>Sign in to the admin panel</h1>
        @if (error()) { <div class="alert error" role="alert"><i class="fas fa-circle-exclamation"></i> {{ error() }}</div> }
        <div class="field">
          <label for="email">Admin email</label>
          <input id="email" class="input" type="email" formControlName="email" autocomplete="username" />
        </div>
        <div class="field">
          <label for="password">Password</label>
          <input id="password" class="input" type="password" formControlName="password" autocomplete="current-password" />
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block" [disabled]="busy()">
          @if (busy()) { <span class="spinner"></span> Signing in… } @else { Sign in }
        </button>
        <a routerLink="/" class="back"><i class="fas fa-arrow-left"></i> Back to store</a>
      </form>
    </div>
  `,
  styles: `
    .wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; background: linear-gradient(160deg, var(--navy-800), var(--navy-950)); }
    .box { width: 100%; max-width: 400px; padding: 32px; display: flex; flex-direction: column; gap: 16px; }
    .brand { font-size: 1.5rem; font-weight: 700; color: var(--navy-900); }
    .brand b { color: var(--orange-500); }
    .brand span { font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-subtle); }
    h1 { font-size: 1.1rem; color: var(--text-muted); font-weight: 500; }
    .back { text-align: center; font-size: 0.88rem; color: var(--text-muted); }
  `
})
export class AdminLogin {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  private router = inject(Router);
  protected busy = signal(false);
  protected error = signal<string | null>(null);
  protected form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required]
  });

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.error.set('Enter your admin email and password.');
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await firstValueFrom(this.api.adminLogin({ email: email.trim(), password }));
      if (res?.message !== 'Login successful') throw { error: res?.message || 'Invalid credentials.' };
      this.auth.startAdminSession(email.trim());
      this.router.navigate(['/admin']);
    } catch (e) {
      const status = (e as { status?: number }).status;
      this.error.set(status === 401 ? 'Incorrect admin email or password.' : errorMessage(e, 'Sign in failed.'));
    } finally {
      this.busy.set(false);
    }
  }
}
