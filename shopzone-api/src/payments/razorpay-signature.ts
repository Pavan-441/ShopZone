import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Pure helpers for Razorpay signatures, amounts and webhook payloads. Nothing here touches the network
 * or the database, so every rule can be reasoned about (and tested over HTTP) in isolation.
 */

/** Hex HMAC-SHA256 of `payload`, the algorithm Razorpay uses for both checkout and webhook signatures. */
export function hmacSha256Hex(
  secret: string,
  payload: string | Buffer,
): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/** Constant-time, case-insensitive comparison of two hex digests (avoids leaking how many leading characters match). */
export function safeEqualHex(expected: string, actual: string): boolean {
  const left = Buffer.from(expected.trim().toLowerCase(), 'utf8');
  const right = Buffer.from(actual.trim().toLowerCase(), 'utf8');
  return left.length === right.length && timingSafeEqual(left, right);
}

export interface CheckoutSignatureInput {
  readonly orderId: string;
  readonly paymentId: string;
  readonly signature: string;
}

/**
 * Razorpay signs a completed checkout as `HMAC_SHA256(order_id + "|" + payment_id, key_secret)`.
 * The signature proves the browser really finished a payment for that exact Razorpay order.
 */
export function isValidCheckoutSignature(
  keySecret: string,
  input: CheckoutSignatureInput,
): boolean {
  return safeEqualHex(
    hmacSha256Hex(keySecret, `${input.orderId}|${input.paymentId}`),
    input.signature,
  );
}

/**
 * Razorpay signs a webhook as `HMAC_SHA256(raw request body, webhook secret)`. It must be computed over the
 * exact bytes received; re-serialising the parsed JSON can reorder or reformat it and break the match.
 */
export function isValidWebhookSignature(
  webhookSecret: string,
  rawBody: Buffer,
  signature: string,
): boolean {
  return safeEqualHex(hmacSha256Hex(webhookSecret, rawBody), signature);
}

/** Converts rupees to paise, Razorpay's smallest unit (₹10.50 → 1050). */
export function toSubunits(amount: number): number {
  return Math.round(amount * 100);
}

/**
 * Sandbox simulation used by the web checkout's "Simulate payment" buttons.
 * Returns `true` or `false` for a simulated outcome and `undefined` when the ids are not simulated.
 * Only ever consulted in `sandbox` mode; real deployments must never honour these prefixes.
 */
export function simulatedOutcome(
  paymentId: string | undefined,
  signature: string | undefined,
): boolean | undefined {
  if (paymentId?.startsWith('pay_test_success')) return true;
  if (paymentId?.startsWith('pay_test_fail')) return false;
  if (signature?.startsWith('simulated_valid_signature')) return true;
  return undefined;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Reads `key` from `value` when it is an object, otherwise `undefined`. */
const field = (value: unknown, key: string): unknown =>
  isRecord(value) ? value[key] : undefined;

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' && value.length > 0 ? value : undefined;

const asNumber = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** The events that mean "money has been collected"; everything else (failed, authorized, refunded…) is ignored. */
const PAID_EVENTS: readonly string[] = ['payment.captured', 'order.paid'];

export type WebhookEvent =
  | {
      readonly kind: 'paid';
      readonly razorpayOrderId: string;
      readonly razorpayPaymentId: string | undefined;
      readonly amountSubunits: number | undefined;
      readonly currency: string | undefined;
    }
  | { readonly kind: 'ignored'; readonly event: string }
  | { readonly kind: 'malformed' };

/**
 * Interprets a Razorpay webhook body. Both `payment.captured` and `order.paid` carry the payment under
 * `payload.payment.entity`, which is the only place the order id, payment id and amount are read from.
 */
export function parseWebhookEvent(body: unknown): WebhookEvent {
  const event = asString(field(body, 'event'));
  if (!event) return { kind: 'malformed' };
  if (!PAID_EVENTS.includes(event)) return { kind: 'ignored', event };

  const payment = field(field(field(body, 'payload'), 'payment'), 'entity');
  const razorpayOrderId = asString(field(payment, 'order_id'));
  if (!razorpayOrderId) return { kind: 'malformed' };

  return {
    kind: 'paid',
    razorpayOrderId,
    razorpayPaymentId: asString(field(payment, 'id')),
    amountSubunits: asNumber(field(payment, 'amount')),
    currency: asString(field(payment, 'currency')),
  };
}

export { asNumber, asString, field, isRecord };

export interface PaymentFacts {
  readonly orderId: string;
  readonly status: string;
  readonly currency: string;
  /** In paise. */
  readonly amount: number;
}

/**
 * The names of the checks a fetched Razorpay payment fails against what the shop expects (empty when it matches).
 * Returning names instead of values keeps amounts out of the logs.
 */
export function paymentMismatches(
  payment: PaymentFacts,
  expected: {
    readonly orderId: string;
    readonly currency: string;
    readonly amountSubunits: number;
  },
): readonly string[] {
  return [
    payment.orderId === expected.orderId ? '' : 'order id',
    payment.status === 'captured' ? '' : 'status',
    payment.currency === expected.currency ? '' : 'currency',
    payment.amount === expected.amountSubunits ? '' : 'amount',
  ].filter((name) => name !== '');
}
