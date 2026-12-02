import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CartService } from '../../core/cart.service';
import { Address, CheckoutPayload, Order, PaymentMethod, PaymentOrderResponse } from '../../core/models';
import { storage } from '../../core/storage';
import { ToastService, errorMessage } from '../../core/toast.service';
import { ProductImage } from '../../shared/product-image';

type Step = 'address' | 'summary' | 'payment';

@Component({
  selector: 'sz-checkout',
  imports: [RouterLink, ReactiveFormsModule, CurrencyPipe, ProductImage],
  templateUrl: './checkout.html',
  styleUrl: './checkout.css'
})
export class Checkout {
  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private router = inject(Router);
  private toast = inject(ToastService);
  protected auth = inject(AuthService);
  protected cart = inject(CartService);

  protected step = signal<Step>('address');
  protected savedAddress = signal<Address | null>(null);
  protected payment = signal<PaymentMethod>('COD');
  protected placing = signal(false);
  protected error = signal<string | null>(null);
  protected session = signal<PaymentOrderResponse | null>(null);
  protected verifying = signal(false);

  // Delivery is free: the backend's order total is the item subtotal.
  protected total = computed(() => this.cart.subtotal());

  protected form = this.fb.nonNullable.group({
    fullName: ['', [Validators.required, Validators.minLength(2)]],
    phone: ['', [Validators.required, Validators.pattern(/^[6-9]\d{9}$/)]],
    street: ['', [Validators.required, Validators.minLength(5)]],
    city: ['', [Validators.required, Validators.minLength(2)]],
    state: ['', [Validators.required, Validators.minLength(2)]],
    pinCode: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]]
  });

  constructor() {
    this.cart.refresh();
    const user = this.auth.user();
    const saved = user ? storage.getJson<Address | null>(this.addressKey(user.id), null) : null;
    if (saved) {
      this.form.setValue(saved);
      this.savedAddress.set(saved);
      this.step.set('summary');
    } else if (user) {
      this.form.patchValue({ fullName: user.name });
    }
  }

  invalid(name: keyof Address): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  saveAddress(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const address = this.form.getRawValue();
    const user = this.auth.user();
    if (user) storage.setJson(this.addressKey(user.id), address);
    this.savedAddress.set(address);
    this.step.set('summary');
  }

  editAddress(): void {
    this.step.set('address');
  }

  async placeOrder(): Promise<void> {
    const user = this.auth.user();
    const address = this.savedAddress();
    if (!user || !address || !this.cart.items().length) return;
    this.error.set(null);
    this.placing.set(true);
    try {
      if (this.payment() === 'COD') {
        await this.submitOrder({ paymentMethod: 'COD', paymentStatus: 'PENDING' });
      } else {
        const session = await firstValueFrom(this.api.createPaymentOrder({ amount: this.total(), currency: 'INR', userId: user.id }));
        this.session.set(session);
        this.openGateway(session);
      }
    } catch (e) {
      this.error.set(errorMessage(e, 'We couldn’t place your order. Please try again.'));
    } finally {
      this.placing.set(false);
    }
  }

  // Sandbox: the backend treats pay_test_success_* as verified and pay_test_fail_* as failed.
  async simulate(success: boolean): Promise<void> {
    const s = this.session();
    if (!s) return;
    const stamp = Date.now();
    await this.completePayment(
      success ? `pay_test_success_${stamp}` : `pay_test_fail_${stamp}`,
      s.razorpayOrderId,
      success ? `simulated_valid_signature_${stamp}` : 'invalid_signature'
    );
  }

  cancelPayment(): void {
    this.session.set(null);
    this.toast.info('Payment cancelled. Your cart is unchanged.');
  }

  private openGateway(session: PaymentOrderResponse): void {
    const Razorpay = typeof window !== 'undefined' ? (window as unknown as { Razorpay?: new (o: object) => { open(): void } }).Razorpay : undefined;
    if (!Razorpay) return;
    const address = this.savedAddress();
    try {
      new Razorpay({
        key: session.keyId || environment.razorpayKeyId,
        // The backend reports amounts in paise, like Razorpay's own API.
        amount: session.amountInSubunits ?? Math.round(this.total() * 100),
        currency: session.currency || 'INR',
        name: 'ShopZone',
        description: 'Order payment',
        order_id: session.razorpayOrderId,
        prefill: { name: address?.fullName, contact: address?.phone, email: this.auth.user()?.email },
        theme: { color: '#172756' },
        handler: (r: { razorpay_payment_id: string; razorpay_order_id?: string; razorpay_signature?: string }) =>
          this.completePayment(r.razorpay_payment_id, r.razorpay_order_id || session.razorpayOrderId, r.razorpay_signature || '')
      }).open();
    } catch {
      /* fall back to the sandbox dialog */
    }
  }

  private async completePayment(paymentId: string, orderId: string, signature: string): Promise<void> {
    this.verifying.set(true);
    try {
      const result = await firstValueFrom(
        this.api.verifyPayment({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: signature })
      );
      if (!result.verified && result.status !== 'PAID') {
        this.session.set(null);
        this.error.set('Your payment could not be verified, so no order was placed and you were not charged. Please try again or choose Cash on Delivery.');
        return;
      }
      await this.submitOrder({
        paymentMethod: 'RAZORPAY',
        paymentStatus: 'PAID',
        paymentId,
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
        paymentDetails: { gateway: 'RAZORPAY', razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: signature }
      });
    } catch (e) {
      this.session.set(null);
      this.error.set(errorMessage(e, 'Payment went through but the order could not be saved. Please contact support with your payment ID: ' + paymentId));
    } finally {
      this.verifying.set(false);
    }
  }

  private async submitOrder(payment: Partial<CheckoutPayload> & { paymentMethod: PaymentMethod }): Promise<void> {
    const user = this.auth.user()!;
    const a = this.savedAddress()!;
    const order: Order = await firstValueFrom(
      this.api.createOrder({
        userId: user.id,
        shippingAddress: `${a.street.trim()}, ${a.city.trim()}, ${a.state.trim()} - ${a.pinCode.trim()} (Recipient: ${a.fullName.trim()})`,
        contactPhone: a.phone.trim(),
        ...payment
      })
    );
    this.session.set(null);
    this.cart.reset();
    this.router.navigate(['/orders', order.id], { queryParams: { placed: 1 }, replaceUrl: true });
  }

  private addressKey(userId: number): string {
    return `address_${userId}`;
  }
}
