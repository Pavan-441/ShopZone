import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AddressService } from '../../core/address.service';
import { ApiService } from '../../core/api.service';
import { AuthService } from '../../core/auth.service';
import { CartService } from '../../core/cart.service';
import { formatAddress } from '../../core/catalog';
import { CheckoutPayload, Order, PaymentMethod, PaymentOrderResponse, SavedAddress } from '../../core/models';
import { ToastService, errorMessage } from '../../core/toast.service';
import { AddressForm } from '../../shared/address-form';
import { ProductImage } from '../../shared/product-image';

@Component({
  selector: 'sz-checkout',
  imports: [RouterLink, CurrencyPipe, ProductImage, AddressForm],
  templateUrl: './checkout.html',
  styleUrl: './checkout.css'
})
export class Checkout {
  private api = inject(ApiService);
  private router = inject(Router);
  private toast = inject(ToastService);
  private auth = inject(AuthService);
  protected cart = inject(CartService);
  protected addressBook = inject(AddressService);

  protected selectedId = signal<number | null>(null);
  protected adding = signal(false);
  protected showAllAddresses = signal(false);
  protected payment = signal<PaymentMethod>('COD');
  protected placing = signal(false);
  protected error = signal<string | null>(null);
  protected session = signal<PaymentOrderResponse | null>(null);
  protected verifying = signal(false);
  protected readonly formatAddress = formatAddress;

  // Delivery is free: the backend's order total is the item subtotal.
  protected total = computed(() => this.cart.subtotal());
  protected selected = computed(() => this.addressBook.addresses().find(a => a.id === this.selectedId()) ?? null);
  protected visibleAddresses = computed(() => {
    const list = this.addressBook.addresses();
    if (this.showAllAddresses() || list.length <= 3) return list;
    const top = list.slice(0, 3);
    const sel = this.selected();
    return sel && !top.includes(sel) ? [...top.slice(0, 2), sel] : top;
  });
  protected readyToPlace = computed(() => !!this.selected() && this.cart.items().length > 0 && !this.adding());

  constructor() {
    this.cart.refresh();
    // Pre-select the default address, and open the form when there is none yet.
    effect(() => {
      const loaded = this.addressBook.loaded();
      const def = this.addressBook.defaultAddress();
      untracked(() => {
        if (!loaded) return;
        if (!this.selected() && def) this.selectedId.set(def.id);
        if (!this.addressBook.addresses().length) this.adding.set(true);
      });
    });
  }

  select(a: SavedAddress): void {
    this.selectedId.set(a.id);
  }

  addressAdded(a: SavedAddress): void {
    this.selectedId.set(a.id);
    this.adding.set(false);
    this.toast.success('Address saved and selected');
  }

  async placeOrder(): Promise<void> {
    const user = this.auth.user();
    if (!user || !this.selected() || !this.cart.items().length) return;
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
    const address = this.selected();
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
    const a = this.selected()!;
    const order: Order = await firstValueFrom(
      this.api.createOrder({
        userId: user.id,
        shippingAddress: `${a.street}, ${a.city}, ${a.state} - ${a.pinCode} (Recipient: ${a.fullName})`,
        contactPhone: a.phone,
        ...payment
      })
    );
    this.session.set(null);
    this.cart.reset();
    this.router.navigate(['/orders', order.id], { queryParams: { placed: 1 }, replaceUrl: true });
  }
}
