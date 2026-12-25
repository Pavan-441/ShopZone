/**
 * Razorpay's hosted checkout (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/),
 * used when the API reports `mode: 'live'`. In `sandbox` mode the checkout page shows its own
 * "Simulate payment" dialog instead and never loads this script.
 *
 * The browser only collects the payment. It never decides the price or whether the order is paid: the
 * three values returned here are sent to the API, which verifies the signature and compares the captured
 * amount with the order total before accepting the order.
 */

export interface RazorpayCheckoutResult {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckoutOptions {
  key: string;
  /** Amount in paise, exactly as returned by the API. */
  amount: number;
  currency: string;
  /** The Razorpay order created by the API (`razorpayOrderId`). */
  order_id: string;
  name: string;
  prefill?: { name?: string; email?: string; contact?: string };
  handler: (result: RazorpayCheckoutResult) => void;
  modal?: { ondismiss?: () => void };
}

interface RazorpayInstance {
  open(): void;
  on(event: 'payment.failed', listener: (response: { error?: { description?: string } }) => void): void;
}

type RazorpayConstructor = new (options: RazorpayCheckoutOptions) => RazorpayInstance;

declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

const CHECKOUT_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

/**
 * Razorpay is hidden from checkout (and the "refund to Razorpay" return option) unless the web build sets
 * `VITE_ENABLE_RAZORPAY=true`. The code stays in place so it can be switched back on later; the API's own
 * `PAYMENT_MODE` decides whether it will accept Razorpay payments at all.
 */
export const RAZORPAY_ENABLED = import.meta.env.VITE_ENABLE_RAZORPAY === 'true';

/** Raised when the customer closes the Razorpay window without paying. */
export class PaymentCancelledError extends Error {
  constructor() {
    super('Payment was cancelled. You can try again or choose Cash on Delivery.');
    this.name = 'PaymentCancelledError';
  }
}

let scriptPromise: Promise<RazorpayConstructor> | undefined;

function loadCheckoutScript(): Promise<RazorpayConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  scriptPromise ??= new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.onload = () => {
      if (window.Razorpay) resolve(window.Razorpay);
      else reject(new Error('Razorpay checkout did not load.'));
    };
    script.onerror = () => {
      scriptPromise = undefined;
      reject(new Error('Could not load Razorpay. Check your connection and try again.'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/** Opens Razorpay checkout and resolves with the signed payment result, or rejects if cancelled or declined. */
export async function payWithRazorpay(
  options: Omit<RazorpayCheckoutOptions, 'handler' | 'modal'>,
): Promise<RazorpayCheckoutResult> {
  const Razorpay = await loadCheckoutScript();
  return new Promise<RazorpayCheckoutResult>((resolve, reject) => {
    const checkout = new Razorpay({
      ...options,
      handler: resolve,
      modal: { ondismiss: () => reject(new PaymentCancelledError()) },
    });
    checkout.on('payment.failed', (response) =>
      reject(new Error(response.error?.description ?? 'The payment was declined.')),
    );
    checkout.open();
  });
}
