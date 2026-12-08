import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CartService } from '../../core/cart.service';
import { ToastService, errorMessage } from '../../core/toast.service';
import { safeReturnUrl } from './login';

@Component({
  selector: 'sz-signup',
  imports: [RouterLink, ReactiveFormsModule],
  template: `
    <div class="container">
      <div class="card auth">
        <div class="panel">
          <h1>Looks like you’re new here!</h1>
          <p>Create your ShopZone account in seconds and start shopping everyday essentials.</p>
          <ul>
            <li><i class="fas fa-truck-fast"></i> Free delivery on every order</li>
            <li><i class="fas fa-money-bill-wave"></i> Cash on delivery available</li>
            <li><i class="fas fa-shield-halved"></i> Secure online payments</li>
          </ul>
          <i class="fas fa-store art" aria-hidden="true"></i>
        </div>

        <form class="form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <h2>Create your account</h2>
          @if (cart.count()) {
            <div class="alert info"><i class="fas fa-cart-shopping"></i> {{ cart.count() }} item{{ cart.count() === 1 ? '' : 's' }} in your cart will be added to your account.</div>
          }
          @if (error()) {
            <div class="alert error" role="alert"><i class="fas fa-circle-exclamation"></i> {{ error() }}</div>
          }
          <div class="field">
            <label for="name">Full name</label>
            <input id="name" class="input" formControlName="name" autocomplete="name" [class.invalid]="touched('name')" />
            @if (touched('name')) { <span class="field-error">Name must be 3–50 characters.</span> }
          </div>
          <div class="field">
            <label for="email">Email address</label>
            <input id="email" class="input" type="email" formControlName="email" autocomplete="email" [class.invalid]="touched('email')" />
            @if (touched('email')) { <span class="field-error">Enter a valid email address.</span> }
          </div>
          <div class="field">
            <label for="password">Password</label>
            <div class="input-group">
              <input id="password" class="input" [type]="show() ? 'text' : 'password'" formControlName="password" autocomplete="new-password" [class.invalid]="touched('password')" />
              <button type="button" class="toggle" (click)="show.set(!show())" [attr.aria-label]="show() ? 'Hide password' : 'Show password'">
                <i [class]="show() ? 'far fa-eye-slash' : 'far fa-eye'"></i>
              </button>
            </div>
            <span [class]="touched('password') ? 'field-error' : 'field-hint'">At least 6 characters</span>
          </div>
          <button type="submit" class="btn btn-accent btn-lg btn-block" [disabled]="busy()">
            @if (busy()) { <span class="spinner"></span> Creating account… } @else { Create account }
          </button>
          <p class="fine">By creating an account, you agree to ShopZone’s <a routerLink="/terms">Terms of Use</a> and <a routerLink="/privacy">Privacy Policy</a>.</p>
          <p class="switch">Already have an account? <a routerLink="/login" [queryParams]="returnUrl() ? { returnUrl: returnUrl() } : {}">Log in</a></p>
        </form>
      </div>
    </div>
  `,
  styleUrl: './auth.css'
})
export class Signup {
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
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(50)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6)]]
  });

  touched(name: 'name' | 'email' | 'password'): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, email, password } = this.form.getRawValue();
    this.error.set(null);
    this.busy.set(true);
    try {
      const result = await firstValueFrom(this.api.register({ name: name.trim(), email: email.trim(), password }));
      if (result !== 'Registered Successfully') {
        this.error.set(/exists/i.test(result) ? 'An account with this email already exists. Try logging in instead.' : result);
        return;
      }
      const res = await firstValueFrom(this.api.login({ email: email.trim(), password }));
      this.auth.startSession(res, email.trim());
      this.toast.success(`Welcome to ShopZone, ${name.trim().split(' ')[0]}!`);
      this.router.navigateByUrl(safeReturnUrl(this.returnUrl()));
    } catch (e) {
      this.error.set(errorMessage(e, 'We couldn’t create your account. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }
}
