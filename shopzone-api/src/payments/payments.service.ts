import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import {
  DEFAULT_PAYMENT_MODE,
  PaymentMode,
  parsePaymentMode,
} from './payment-mode';
import {
  RazorpayApiError,
  RazorpayCredentials,
  RazorpayPayment,
  createRazorpayOrder,
  fetchRazorpayPayment,
} from './razorpay-client';
import {
  isValidCheckoutSignature,
  isValidWebhookSignature,
  parseWebhookEvent,
  paymentMismatches,
  simulatedOutcome,
  toSubunits,
} from './razorpay-signature';

export interface PaymentVerificationInput {
  readonly razorpayOrderId?: string;
  readonly razorpayPaymentId?: string;
  readonly razorpaySignature?: string;
}

/** What the checkout needs to start a payment. `amount` is in paise. */
export interface PaymentOrderSession {
  readonly userId: number | undefined;
  readonly amount: number;
  readonly amountInSubunits: number;
  readonly currency: string;
  readonly gateway: 'RAZORPAY';
  readonly mode: PaymentMode;
  readonly razorpayOrderId: string;
  readonly keyId: string;
}

/** What the webhook did: `updated` is true only when it marked an unpaid order as paid (see `handleRazorpayWebhook`). */
export interface WebhookAck {
  readonly ok: true;
  readonly updated: boolean;
  readonly orderId?: number;
  readonly idempotent?: boolean;
  readonly reason?: string;
}

/** Razorpay's minimum order is ₹1.00 (100 paise). */
const MIN_AMOUNT_SUBUNITS = 100;

/**
 * Everything the shop does with Razorpay, in the order a payment happens:
 *
 *  1. `createPaymentOrder`  – the checkout asks for a payment session (a Razorpay order). The amount is the
 *     server's own price for the customer's cart, never a figure sent by the browser.
 *  2. `verifyPayment`       – after the customer pays, the signature Razorpay returns is checked.
 *  3. `assertPaymentCoversOrder` – when the shop order is placed, the payment must be real, unused and
 *     exactly equal to the server-computed order total. The order is created already PAID.
 *  4. `handleRazorpayWebhook` – Razorpay's own server-to-server notification. It marks an existing
 *     unpaid order as paid when the amount matches, and otherwise only logs; it never creates an order.
 *
 * Behaviour depends on `PAYMENT_MODE` (see `payment-mode.ts`; unset means `disabled`). Secrets have no
 * defaults: a missing key means the corresponding feature refuses to work rather than falling back to a value
 * stored in the repo.
 *
 * Not automated yet: refunds. Cancelling a paid order marks it `REFUND_PENDING`; the money is returned
 * by hand from the Razorpay dashboard.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  readonly mode: PaymentMode;
  private readonly keyId: string;
  private readonly keySecret: string;
  private readonly webhookSecret: string;
  private readonly defaultCurrency: string;

  constructor(
    config: ConfigService,
    // Payment ids and Razorpay order ids are unique across all stores, and the webhook has no store, so the
    // replay checks look at every store's orders.
    private readonly prisma: PlatformPrismaService,
  ) {
    this.mode =
      parsePaymentMode(config.get<string>('PAYMENT_MODE')) ??
      DEFAULT_PAYMENT_MODE;
    this.keyId = config.get<string>('RAZORPAY_KEY_ID', '');
    this.keySecret = config.get<string>('RAZORPAY_KEY_SECRET', '');
    this.webhookSecret = config.get<string>('RAZORPAY_WEBHOOK_SECRET', '');
    this.defaultCurrency = config
      .get<string>('PAYMENT_CURRENCY', 'INR')
      .toUpperCase();
  }

  /**
   * Step 1. Starts a payment session for `amount` rupees.
   * Sandbox: returns a made-up order id (no network call). Live: creates a real Razorpay order.
   * `amount` must be the server-computed order total (see `OrdersService.quote`); callers never pass the
   * figure the browser displays, so the payment can only ever equal what step 3 will demand.
   */
  async createPaymentOrder(
    userId: number | undefined,
    amount: number,
    currency?: string,
  ): Promise<PaymentOrderSession> {
    this.assertOnlinePaymentsEnabled();

    const subunits = toSubunits(amount);
    if (!Number.isFinite(amount) || subunits < MIN_AMOUNT_SUBUNITS) {
      throw new BadRequestException('Amount must be at least ₹1.00');
    }
    const requested = currency?.trim().toUpperCase();
    if (requested && requested !== this.defaultCurrency) {
      throw new BadRequestException(
        `Only ${this.defaultCurrency} payments are supported`,
      );
    }

    const razorpayOrderId =
      this.mode === 'live'
        ? await this.createLiveOrder(subunits, userId)
        : `order_test_sim_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    return {
      userId,
      amount: subunits,
      amountInSubunits: subunits,
      currency: this.defaultCurrency,
      gateway: 'RAZORPAY',
      mode: this.mode,
      razorpayOrderId,
      keyId: this.keyId,
    };
  }

  /**
   * Step 2. Is this a genuine, completed checkout?
   *
   * Live: the HMAC signature must match, nothing else is accepted. Sandbox: the simulated ids used by the
   * web checkout's test buttons are also accepted so developers can run the flow without Razorpay.
   * Disabled: always false.
   */
  verifyPayment(input?: PaymentVerificationInput): boolean {
    if (!input || this.mode === 'disabled') return false;
    const {
      razorpayPaymentId: paymentId,
      razorpayOrderId: orderId,
      razorpaySignature: signature,
    } = input;

    if (this.mode === 'sandbox') {
      const simulated = simulatedOutcome(paymentId, signature);
      if (simulated !== undefined) return simulated;
    }

    if (!orderId || !paymentId || !signature || !this.keySecret) return false;
    return isValidCheckoutSignature(this.keySecret, {
      orderId,
      paymentId,
      signature,
    });
  }

  /**
   * Step 3. Called while placing an order, after `verifyPayment` passed and the server has computed
   * `expectedTotal` (rupees). Live mode only; in sandbox there is no Razorpay record to compare.
   *
   * Rejects the order unless the payment (fetched from Razorpay, not taken from the browser) is captured,
   * belongs to this Razorpay order, equals the total to the paisa, and has not already paid for another order.
   * The "already used" lookup is a friendly pre-check; the unique indexes on `orders.payment_id` and
   * `orders.razorpay_order_id` are what stop two simultaneous requests from both succeeding.
   * If a customer paid the wrong amount the order is refused, and the captured money must be refunded manually.
   */
  async assertPaymentCoversOrder(input: {
    readonly razorpayOrderId: string | null;
    readonly razorpayPaymentId: string;
    readonly expectedTotal: number;
  }): Promise<void> {
    if (this.mode !== 'live') return;
    const { razorpayOrderId, razorpayPaymentId, expectedTotal } = input;
    if (!razorpayOrderId)
      throw new BadRequestException('Payment verification failed');

    const alreadyUsed = await this.prisma.order.findFirst({
      where: { OR: [{ paymentId: razorpayPaymentId }, { razorpayOrderId }] },
      select: { id: true },
    });
    if (alreadyUsed)
      throw new ConflictException(
        'This payment has already been used for an order',
      );

    const payment = await this.fetchLivePayment(razorpayPaymentId);
    const failed = paymentMismatches(payment, {
      orderId: razorpayOrderId,
      currency: this.defaultCurrency,
      amountSubunits: toSubunits(expectedTotal),
    });
    if (failed.length > 0) {
      // Ids and check names only: amounts are not written to logs.
      this.logger.warn(
        `Payment ${razorpayPaymentId} does not match its order (${failed.join(', ')})`,
      );
      throw new BadRequestException(
        'Payment does not match this order. If money was deducted, contact the store for a refund.',
      );
    }
  }

  /**
   * Step 4. Razorpay's server-to-server notification.
   *
   * A shop order exists only after step 3 and is created already PAID, so a signed `payment.captured` /
   * `order.paid` event normally finds nothing to do. If the order exists but is still unpaid, a matching payment marks it
   * PAID; that is the only change made here. The event can also show that money was captured for a
   * Razorpay order that has no shop order. That is normal for a few seconds while the customer's browser
   * finishes checkout, but if it persists the customer paid and closed the tab, and someone must refund the
   * payment or create the order by hand (a stored payment intent would automate this; not built yet).
   *
   * The signature is checked over the raw request bytes, in constant time. A validly signed event always
   * gets 200 so Razorpay does not keep retrying events we deliberately ignore. A captured payment marks its order
   * paid only when the amount and currency match the order total; anything else is left for a person to check.
   */
  async handleRazorpayWebhook(
    body: unknown,
    signature: string | undefined,
    rawBody: Buffer | undefined,
  ): Promise<WebhookAck> {
    if (this.mode === 'disabled')
      return {
        ok: true,
        updated: false,
        reason: 'Online payments are disabled',
      };
    if (!this.webhookSecret)
      throw new ServiceUnavailableException(
        'Razorpay webhook secret is not configured',
      );
    if (!signature?.trim())
      throw new UnauthorizedException('Missing x-razorpay-signature header');
    if (!rawBody)
      throw new BadRequestException(
        'Raw request body is unavailable for signature verification',
      );
    if (!isValidWebhookSignature(this.webhookSecret, rawBody, signature)) {
      throw new UnauthorizedException('Invalid Razorpay webhook signature');
    }

    const event = parseWebhookEvent(body);
    if (event.kind === 'malformed')
      return {
        ok: true,
        updated: false,
        reason: 'Unrecognised webhook payload',
      };
    if (event.kind === 'ignored')
      return {
        ok: true,
        updated: false,
        reason: `Event ${event.event} does not confirm payment`,
      };

    const paymentRef = event.razorpayPaymentId ?? 'unknown payment';
    const order = await this.prisma.order.findFirst({
      where: { razorpayOrderId: event.razorpayOrderId },
    });
    if (!order) {
      this.logger.warn(
        `Captured ${paymentRef} (Razorpay order ${event.razorpayOrderId}) has no shop order yet. Normal while checkout finishes; if it persists, refund it or create the order by hand`,
      );
      return { ok: true, updated: false, reason: 'Order not found' };
    }

    const orderId = Number(order.id);
    if (order.orderStatus === 'CANCELLED') {
      this.logger.warn(
        `Captured ${paymentRef} belongs to cancelled order ${orderId}; a refund is required`,
      );
      return {
        ok: true,
        updated: false,
        orderId,
        reason: 'Order is cancelled',
      };
    }
    if (order.paymentStatus !== 'PAID') {
      const mismatches = [
        event.currency?.toUpperCase() === this.defaultCurrency
          ? ''
          : 'currency',
        event.amountSubunits === toSubunits(order.totalAmount) ? '' : 'amount',
      ].filter((name) => name !== '');
      if (mismatches.length > 0) {
        // Names only, so amounts stay out of the logs.
        this.logger.warn(
          `Captured ${paymentRef} for order ${orderId} does not match the order (${mismatches.join(', ')}); not marked paid, check it by hand`,
        );
        return {
          ok: true,
          updated: false,
          orderId,
          reason: `Payment does not match the order: ${mismatches.join(', ')}`,
        };
      }
      await this.prisma.order.update({
        where: { id: order.id },
        data: {
          paymentStatus: 'PAID',
          ...(event.razorpayPaymentId && !order.paymentId
            ? { paymentId: event.razorpayPaymentId }
            : {}),
        },
      });
      this.logger.log(
        `Webhook reconciled order ${orderId} to PAID (${paymentRef})`,
      );
      return {
        ok: true,
        updated: true,
        orderId,
      };
    }
    return { ok: true, updated: false, idempotent: true, orderId };
  }

  private assertOnlinePaymentsEnabled(): void {
    if (this.mode === 'disabled')
      throw new BadRequestException(
        'Online payments are not available. Please choose another payment method.',
      );
  }

  private liveCredentials(): RazorpayCredentials {
    if (!this.keyId || !this.keySecret)
      throw new ServiceUnavailableException(
        'Online payments are not configured',
      );
    return { keyId: this.keyId, keySecret: this.keySecret };
  }

  private async createLiveOrder(
    amountSubunits: number,
    userId: number | undefined,
  ): Promise<string> {
    try {
      const order = await createRazorpayOrder(this.liveCredentials(), {
        amountSubunits,
        currency: this.defaultCurrency,
        receipt: `shopzone_${userId ?? 'guest'}_${Date.now()}`,
      });
      return order.id;
    } catch (error) {
      throw this.gatewayFailure('create the payment order', error);
    }
  }

  private async fetchLivePayment(paymentId: string): Promise<RazorpayPayment> {
    try {
      return await fetchRazorpayPayment(this.liveCredentials(), paymentId);
    } catch (error) {
      throw this.gatewayFailure('confirm the payment', error);
    }
  }

  /** Logs the real cause, but tells the customer only that the gateway could not be reached. */
  private gatewayFailure(action: string, error: unknown): Error {
    if (error instanceof ServiceUnavailableException) return error;
    const detail =
      error instanceof RazorpayApiError ? error.message : 'unexpected error';
    this.logger.error(`Razorpay: could not ${action}: ${detail}`);
    return new BadGatewayException(
      'The payment gateway is not responding. Please try again.',
    );
  }
}
