import { Component, OnInit, ChangeDetectorRef, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, DecimalPipe, DatePipe, isPlatformBrowser } from '@angular/common';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { Navbar } from '../../ReusableComponents/navbar/navbar';
import { Footer } from '../../ReusableComponents/footer/footer';
import { DataService } from '../../data-service';
import { Order, CheckoutPayload, PaymentMethod, PaymentOrderResponse } from '../../models/order.model';
import { environment } from '../../../environments/environment';

@Component({
  standalone: true,
  selector: 'app-checkout',
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    RouterModule,
    Navbar,
    Footer,
    DecimalPipe,
    DatePipe
  ],
  templateUrl: './checkout.html',
  styleUrls: ['./checkout.css']
})
export class Checkout implements OnInit {
  checkoutForm!: FormGroup;
  cartItems: any[] = [];
  subtotal: number = 0;
  shippingFee: number = 0;
  grandTotal: number = 0;
  userId: number = 0;

  selectedPaymentMethod: PaymentMethod = 'COD';
  isLoadingCart: boolean = true;
  isSubmitting: boolean = false;
  orderPlaced: boolean = false;
  placedOrder: Order | null = null;

  message: string = '';
  messageType: 'success' | 'error' | 'info' | '' = '';

  // Payment Gateway Simulator Modal State
  showPaymentModal: boolean = false;
  paymentOrderSession: PaymentOrderResponse | null = null;
  isProcessingPayment: boolean = false;

  private platformId = inject(PLATFORM_ID);

  constructor(
    private fb: FormBuilder,
    private dataService: DataService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    this.initForm();
    if (isPlatformBrowser(this.platformId)) {
      this.loadUserDataAndCart();
    } else {
      this.isLoadingCart = false;
    }
  }

  private initForm(): void {
    let savedName = '';
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      savedName = localStorage.getItem('userName') || '';
    }

    this.checkoutForm = this.fb.group({
      fullName: [savedName, [Validators.required, Validators.minLength(2)]],
      contactPhone: ['', [Validators.required, Validators.pattern('^[0-9]{10}$')]],
      streetAddress: ['', [Validators.required, Validators.minLength(5)]],
      city: ['', [Validators.required, Validators.minLength(2)]],
      state: ['', [Validators.required, Validators.minLength(2)]],
      pinCode: ['', [Validators.required, Validators.pattern('^[0-9]{6}$')]]
    });
  }

  loadUserDataAndCart(): void {
    if (typeof localStorage === 'undefined') return;

    const storedUserId = localStorage.getItem('userId');
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';

    if (!isLoggedIn || !storedUserId) {
      this.router.navigate(['/login']);
      return;
    }

    this.userId = Number(storedUserId);
    this.isLoadingCart = true;
    this.cdr.detectChanges();

    this.dataService.getCartItems(this.userId).subscribe({
      next: (items: any[]) => {
        this.cartItems = items || [];
        this.calculateTotals();
        this.isLoadingCart = false;
        if (this.cartItems.length === 0) {
          this.showMessage('Your cart is empty. Please add items before checking out.', 'info');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Checkout: Error loading cart items:', err);
        this.showMessage('Failed to load cart items. Please try again.', 'error');
        this.isLoadingCart = false;
        this.cdr.detectChanges();
      }
    });
  }

  calculateTotals(): void {
    this.subtotal = this.cartItems.reduce((sum, item) => {
      const price = item.products?.price ?? item.product?.price ?? item.price ?? 0;
      return sum + price * item.quantity;
    }, 0);

    // Free shipping for orders over 500, else 40 INR
    this.shippingFee = this.subtotal > 500 || this.subtotal === 0 ? 0 : 40;
    this.grandTotal = this.subtotal + this.shippingFee;
  }

  getItemPrice(item: any): number {
    return item.products?.price ?? item.product?.price ?? item.price ?? 0;
  }

  getItemName(item: any): string {
    return item.products?.name ?? item.product?.name ?? item.productName ?? 'Product';
  }

  getItemImage(item: any): string {
    return item.products?.imageUrl ?? item.product?.imageUrl ?? item.productImageUrl ?? 'assets/placeholder.png';
  }

  setPaymentMethod(method: PaymentMethod): void {
    this.selectedPaymentMethod = method;
    this.cdr.detectChanges();
  }

  private buildFullAddress(): string {
    const v = this.checkoutForm.value;
    return `${v.streetAddress.trim()}, ${v.city.trim()}, ${v.state.trim()} - ${v.pinCode.trim()} (Recipient: ${v.fullName.trim()})`;
  }

  onFormSubmit(): void {
    if (this.cartItems.length === 0) {
      this.showMessage('Cannot place order: your cart is empty.', 'error');
      return;
    }

    if (this.checkoutForm.invalid) {
      this.checkoutForm.markAllAsTouched();
      this.showMessage('Please fix all highlighted errors in the shipping form.', 'error');
      return;
    }

    if (this.selectedPaymentMethod === 'COD') {
      this.processCodOrder();
    } else if (this.selectedPaymentMethod === 'RAZORPAY') {
      this.initiateOnlinePayment();
    }
  }

  private processCodOrder(): void {
    this.isSubmitting = true;
    this.cdr.detectChanges();

    const payload: CheckoutPayload = {
      userId: this.userId,
      shippingAddress: this.buildFullAddress(),
      contactPhone: this.checkoutForm.value.contactPhone.trim(),
      paymentMethod: 'COD',
      paymentStatus: 'PENDING'
    };

    this.dataService.createOrder(payload).subscribe({
      next: (order: Order) => {
        this.isSubmitting = false;
        this.orderPlaced = true;
        this.placedOrder = order;
        this.cartItems = [];
        this.showMessage('Order placed successfully!', 'success');
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Checkout: Error creating COD order:', err);
        this.isSubmitting = false;
        this.showMessage(err.error?.message || 'Failed to place order. Please try again.', 'error');
        this.cdr.detectChanges();
      }
    });
  }

  private initiateOnlinePayment(): void {
    this.isSubmitting = true;
    this.cdr.detectChanges();

    this.dataService.createPaymentOrder({
      amount: this.grandTotal,
      currency: 'INR',
      userId: this.userId
    }).subscribe({
      next: (paymentOrder: PaymentOrderResponse) => {
        this.isSubmitting = false;
        this.paymentOrderSession = paymentOrder;
        this.showPaymentModal = true;
        this.cdr.detectChanges();

        // If Razorpay SDK is loaded on window, can trigger live popup option
        if (typeof window !== 'undefined' && (window as any).Razorpay) {
          this.tryRazorpayPopup(paymentOrder);
        }
      },
      error: (err) => {
        console.error('Checkout: Error initializing payment:', err);
        this.isSubmitting = false;
        this.showMessage(err.error?.message || 'Failed to initialize payment gateway.', 'error');
        this.cdr.detectChanges();
      }
    });
  }

  private tryRazorpayPopup(paymentOrder: PaymentOrderResponse): void {
    try {
      const options = {
        key: paymentOrder.keyId || environment.razorpayKeyId,
        amount: paymentOrder.amountInSubunits || Math.round(paymentOrder.amount * 100),
        currency: paymentOrder.currency || 'INR',
        name: 'ShopZone',
        description: 'Order Payment',
        order_id: paymentOrder.razorpayOrderId,
        handler: (response: any) => {
          this.verifyAndCompleteGatewayOrder(
            response.razorpay_payment_id,
            response.razorpay_order_id || paymentOrder.razorpayOrderId,
            response.razorpay_signature || 'simulated_valid_signature_live'
          );
        },
        prefill: {
          name: this.checkoutForm.value.fullName,
          contact: this.checkoutForm.value.contactPhone
        },
        theme: {
          color: '#007bff'
        }
      };
      const rzp = new (window as any).Razorpay(options);
      rzp.open();
    } catch (e) {
      console.warn('Razorpay popup open failed, relying on interactive simulator modal:', e);
    }
  }

  simulatePaymentSuccess(): void {
    if (!this.paymentOrderSession) return;
    this.isProcessingPayment = true;
    this.cdr.detectChanges();

    const simulatedPaymentId = 'pay_test_success_' + Date.now();
    const orderId = this.paymentOrderSession.razorpayOrderId;
    const signature = 'simulated_valid_signature_' + Date.now();

    setTimeout(() => {
      this.verifyAndCompleteGatewayOrder(simulatedPaymentId, orderId, signature);
    }, 400);
  }

  simulatePaymentFailure(): void {
    if (!this.paymentOrderSession) return;
    this.isProcessingPayment = true;
    this.cdr.detectChanges();

    const failedPaymentId = 'pay_test_fail_' + Date.now();
    const orderId = this.paymentOrderSession.razorpayOrderId;

    setTimeout(() => {
      this.dataService.verifyPayment({
        razorpayOrderId: orderId,
        razorpayPaymentId: failedPaymentId,
        razorpaySignature: 'invalid_signature'
      }).subscribe({
        next: (res) => {
          this.isProcessingPayment = false;
          this.showPaymentModal = false;
          this.showMessage('Payment simulation failed as requested. Payment status: FAILED', 'error');
          this.cdr.detectChanges();
        },
        error: () => {
          this.isProcessingPayment = false;
          this.showPaymentModal = false;
          this.showMessage('Payment verification rejected: Transaction failed.', 'error');
          this.cdr.detectChanges();
        }
      });
    }, 400);
  }

  private verifyAndCompleteGatewayOrder(paymentId: string, orderId: string, signature: string): void {
    this.dataService.verifyPayment({
      razorpayOrderId: orderId,
      razorpayPaymentId: paymentId,
      razorpaySignature: signature
    }).subscribe({
      next: (verifyRes: any) => {
        if (verifyRes.verified || verifyRes.status === 'PAID') {
          // Complete order creation
          const payload: CheckoutPayload = {
            userId: this.userId,
            shippingAddress: this.buildFullAddress(),
            contactPhone: this.checkoutForm.value.contactPhone.trim(),
            paymentMethod: 'RAZORPAY',
            paymentStatus: 'PAID',
            paymentId: paymentId,
            razorpayOrderId: orderId,
            razorpayPaymentId: paymentId,
            razorpaySignature: signature,
            paymentDetails: {
              gateway: 'RAZORPAY',
              razorpayOrderId: orderId,
              razorpayPaymentId: paymentId,
              razorpaySignature: signature
            }
          };

          this.dataService.createOrder(payload).subscribe({
            next: (order: Order) => {
              this.isProcessingPayment = false;
              this.showPaymentModal = false;
              this.orderPlaced = true;
              this.placedOrder = order;
              this.cartItems = [];
              this.showMessage('Payment verified! Order placed successfully.', 'success');
              this.cdr.detectChanges();
            },
            error: (err) => {
              console.error('Checkout: Order creation after payment failed:', err);
              this.isProcessingPayment = false;
              this.showPaymentModal = false;
              this.showMessage(err.error?.message || 'Payment received but failed to persist order. Contact support.', 'error');
              this.cdr.detectChanges();
            }
          });
        } else {
          this.isProcessingPayment = false;
          this.showPaymentModal = false;
          this.showMessage('Payment signature verification failed.', 'error');
          this.cdr.detectChanges();
        }
      },
      error: (err) => {
        console.error('Checkout: Payment verification error:', err);
        this.isProcessingPayment = false;
        this.showPaymentModal = false;
        this.showMessage('Failed to verify payment with server.', 'error');
        this.cdr.detectChanges();
      }
    });
  }

  closePaymentModal(): void {
    this.showPaymentModal = false;
    this.isProcessingPayment = false;
    this.showMessage('Payment was cancelled.', 'info');
    this.cdr.detectChanges();
  }

  showMessage(msg: string, type: 'success' | 'error' | 'info'): void {
    this.message = msg;
    this.messageType = type;
    this.cdr.detectChanges();
  }

  clearMessage(): void {
    this.message = '';
    this.messageType = '';
    this.cdr.detectChanges();
  }
}
