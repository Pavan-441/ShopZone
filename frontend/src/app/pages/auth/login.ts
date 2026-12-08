import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CartService } from '../../core/cart.service';
import { ToastService, errorMessage } from '../../core/toast.service';

// Only follow same-site paths so a crafted ?returnUrl can't send users elsewhere.
export function safeReturnUrl(url?: string): string {
  return url && url.startsWith('/') && !url.startsWith('//') && !url.startsWith('/login') && !url.startsWith('/signup') ? url : '/';
}

@Component({
  selector: 'sz-login',
  imports: [RouterLink, ReactiveFormsModule],
  template: `
    <div class="container">
      <div class="card auth">
        <div class="panel">
          <h1>Welcome back</h1>
          <p>Log in to track your orders, check out faster and keep your wishlist in one place.</p>
          <ul>
            <li><i class="fas fa-box"></i> Track every order</li>
            <li><i class="far fa-heart"></i> Save favourites for later</li>
            <li><i class="fas fa-bolt"></i> Faster checkout with saved address</li>
          </ul>
          <i class="fas fa-bag-shopping art" aria-hidden="true"></i>
        </div>

        <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <h2>Login to your account</h2>
          @if (cart.count()) {
            <div class="alert info"><i class="fas fa-cart-shopping"></i> {{ cart.count() }} item{{ cart.count() === 1 ? '' : 's' }} in your cart will be added to your account.</div>
          }
          @if (error()) {
            <div class="alert error" role="alert"><i class="fas fa-circle-exclamation"></i> {{ error() }}</div>
          }
          <div class="field">
            <label for="email">Email address</label>
            <input id="email" class="input" type="email" formControlName="email" autocomplete="email" [class.invalid]="touched('email')" />
            @if (touched('email')) { <span class="field-error">Enter a valid email address.</span> }
          </div>
          <div class="field">
            <label for="password">Password</label>
            <div class="input-group">
              <input id="password" class="input" [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="current-password" [class.invalid]="touched('password')" />
              <button type="button" class="toggle" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
                <i [class]="show() ? 'far fa-eye-slash' : 'far fa-eye'"></i>
              </button>
            </div>
            @if (touched('password')) { <span class="field-error">Enter your password.</span> }
          </div>
          <button type="submit" class="btn btn-accent btn-lg btn-block" [disabled]="busy()">
            @if (busy()) { <span class="spinner"></span> Logging in… } @else { Login }
          </button>
          <p class="fine">By continuing, you agree to ShopZone’s <a routerLink="/terms">Terms of Use</a> and <a routerLink="/privacy">Privacy Policy</a>.</p>
          <p class="switch">New to ShopZone? <a routerLink="/signup" [queryParams]="returnUrl() ? { returnUrl: returnUrl() } : {}">Create an account</a></p>
          <p class="admin-link"><a routerLink="/admin/login">Store admin? Sign in here</a></p>
        </form>
      </div>
    </div>
  `,
  styleUrl: './auth.css'
})
export class Login {
  readonly returnUrl = input<string>();

  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  protected cart = inject(CartService);
  private router = inject(Router);
  private toast = inject(ToastService);

  protected show = signal(false);
  protected busy = signal(false);
  protected error = signal<string | null>(null);
  protected form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required]
  });

  touched(name: 'email' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.error.set(null);
    this.busy.set(true);
    try {
      const res = await firstValueFrom(this.api.login({ email: email.trim(), password }));
      const user = this.auth.startSession(res, email.trim());
      if (!user) throw { error: res?.message || 'Login failed. Please try again.' };
      this.toast.success(`Welcome back, ${user.name.split(' ')[0]}!`);
      this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
    } catch (e) {
      const status = (e as { status?: number }).status;
      this.error.set(status === 401 ? 'Incorrect email or password.' : errorMessage(e, 'Login failed. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
