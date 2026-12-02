import { Component, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { errorMessage } from '../../core/toast.service';

@Component({
  selector: 'sz-contact',
  imports: [RouterLink, ReactiveFormsModule],
  template: `
    <div class="container page">
      <nav class="crumbs" aria-label="Breadcrumb"><a routerLink="/">Home</a> <i class="fas fa-chevron-right"></i> <span>Contact us</span></nav>
      <div class="page-head"><div><h1>Contact us</h1><p>We usually reply within one working day.</p></div></div>

      <div class="layout-summary">
        <section class="card">
          @if (sent()) {
            <div class="empty">
              <div class="empty-icon"><i class="fas fa-paper-plane"></i></div>
              <h2>Message sent — thank you!</h2>
              <p>We’ve received your message and will reply to <strong>{{ form.controls.email.value }}</strong> soon.</p>
              <div class="row">
                <button type="button" class="btn btn-outline" (click)="reset()">Send another message</button>
                <a routerLink="/" class="btn btn-primary">Back to shopping</a>
              </div>
            </div>
          } @else {
            <form class="card-body form-grid" [formGroup]="form" (ngSubmit)="submit()" novalidate>
              @if (error()) { <div class="alert error span-2" role="alert"><i class="fas fa-circle-exclamation"></i> {{ error() }}</div> }
              <div class="field">
                <label for="name">Your name</label>
                <input id="name" class="input" formControlName="name" autocomplete="name" [class.invalid]="bad('name')" />
                @if (bad('name')) { <span class="field-error">Please enter your name.</span> }
              </div>
              <div class="field">
                <label for="email">Email address</label>
                <input id="email" class="input" type="email" formControlName="email" autocomplete="email" [class.invalid]="bad('email')" />
                @if (bad('email')) { <span class="field-error">Enter a valid email address.</span> }
              </div>
              <div class="field span-2">
                <label for="subject">Subject</label>
                <input id="subject" class="input" formControlName="subject" placeholder="e.g. Order #123 delivery" [class.invalid]="bad('subject')" />
                @if (bad('subject')) { <span class="field-error">Please add a subject.</span> }
              </div>
              <div class="field span-2">
                <label for="message">Message</label>
                <textarea id="message" class="textarea" rows="6" formControlName="message" [class.invalid]="bad('message')"></textarea>
                @if (bad('message')) { <span class="field-error">Please tell us how we can help.</span> }
              </div>
              <div class="span-2">
                <button type="submit" class="btn btn-accent btn-lg" [disabled]="busy()">
                  @if (busy()) { <span class="spinner"></span> Sending… } @else { <i class="fas fa-paper-plane"></i> Send message }
                </button>
              </div>
            </form>
          }
        </section>

        <aside class="stack">
          <section class="card card-pad ways">
            <h2 class="h">Other ways to reach us</h2>
            <a href="tel:+919876543210"><i class="fas fa-phone"></i><span><strong>+91 98765 43210</strong><span class="subtle">Mon–Fri, 9 AM – 6 PM</span></span></a>
            <a href="mailto:info&#64;shopzone.com"><i class="fas fa-envelope"></i><span><strong>info&#64;shopzone.com</strong><span class="subtle">We reply within a working day</span></span></a>
            <div><i class="fas fa-location-dot"></i><span><strong>ShopZone</strong><span class="subtle">123 E-Commerce St, Shopville, SZ 12345</span></span></div>
          </section>
          <section class="card card-pad faq-cta">
            <i class="far fa-circle-question"></i>
            <div><strong>Looking for a quick answer?</strong><p class="subtle">Delivery, payments, cancellations and more.</p></div>
            <a routerLink="/help" class="btn btn-outline btn-sm">Visit Help Center</a>
          </section>
        </aside>
      </div>
    </div>
  `,
  styles: `
    .h { font-size: 1.05rem; margin-bottom: 6px; }
    .ways { display: flex; flex-direction: column; gap: 14px; }
    .ways a, .ways div { display: flex; gap: 14px; align-items: flex-start; color: var(--text); }
    .ways i { color: var(--orange-500); width: 20px; margin-top: 4px; }
    .ways span span { display: block; }
    .faq-cta { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
    .faq-cta > i { font-size: 1.6rem; color: var(--blue-500); }
  `
})
export class Contact {
  readonly subject = input<string>();

  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private auth = inject(AuthService);
  protected busy = signal(false);
  protected sent = signal(false);
  protected error = signal<string | null>(null);

  protected form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    email: ['', [Validators.required, Validators.email]],
    subject: ['', Validators.required],
    message: ['', [Validators.required, Validators.minLength(5)]]
  });

  constructor() {
    effect(() => {
      const user = this.auth.user();
      const subject = this.subject();
      this.form.patchValue({ name: user?.name ?? '', email: user?.email ?? '', subject: subject ?? '' });
    });
  }

  bad(name: 'name' | 'email' | 'subject' | 'message'): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    const v = this.form.getRawValue();
    try {
      await firstValueFrom(this.api.submitContact({ name: v.name.trim(), email: v.email.trim(), subject: v.subject.trim(), message: v.message.trim() }));
      this.sent.set(true);
    } catch (e) {
      this.error.set(errorMessage(e, 'Your message couldn’t be sent. Please try again.'));
    } finally {
      this.busy.set(false);
    }
  }

  reset(): void {
    this.form.controls.subject.reset('');
    this.form.controls.message.reset('');
    this.sent.set(false);
  }
}
