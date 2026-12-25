/**
 * Rules for paying an order straight to the shop's own UPI ID ("UPI" payment method).
 *
 * Unlike Razorpay, the app cannot see the bank transfer. The customer pays in their UPI app, then types the
 * UPI reference (UTR) it shows. The order is placed with the payment PENDING; staff compare the reference and
 * amount with the bank or UPI app and then confirm or reject the payment. Until it is confirmed the order
 * cannot be shipped. Everything here is pure so each rule can be checked without a database.
 *
 * Reference: the UPI transaction reference NPCI calls the UTR is 12 digits; some apps show a longer
 * alphanumeric transaction id instead, so 12-22 letters and digits are accepted.
 */

export const UPI_METHOD = 'UPI';

/** Khata is no longer accepted online; orders placed with it earlier still have to be cancelled and returned correctly. */
export const KHATA_METHOD = 'KHATA';

/** The accepted reference length. Every message, validator and pattern below is built from these two numbers. */
export const UPI_REFERENCE_MIN_LENGTH = 12;
export const UPI_REFERENCE_MAX_LENGTH = 22;
/** Longest raw input accepted before normalising (customers often type spaces, e.g. "4123 4567 8901"). */
export const UPI_REFERENCE_INPUT_MAX_LENGTH = 40;

/** Shown to customers when a reference is missing or malformed. */
export const UPI_REFERENCE_RULE = `${UPI_REFERENCE_MIN_LENGTH} to ${UPI_REFERENCE_MAX_LENGTH} letters and digits`;

const UPI_REFERENCE_PATTERN = new RegExp(
  `^[A-Z0-9]{${UPI_REFERENCE_MIN_LENGTH},${UPI_REFERENCE_MAX_LENGTH}}$`,
);

/** Returns the reference with spaces removed and upper-cased, or `undefined` when it is missing or malformed. */
export function normalizeUpiReference(
  raw: string | undefined,
): string | undefined {
  const value = raw?.replace(/\s+/g, '').toUpperCase();
  return value !== undefined && UPI_REFERENCE_PATTERN.test(value)
    ? value
    : undefined;
}

export type UpiReviewOutcome = 'CONFIRMED' | 'REJECTED';

export interface UpiReviewableOrder {
  readonly paymentMethod: string;
  readonly paymentStatus: string;
  readonly orderStatus: string;
}

/**
 * Payment status of a cancelled UPI order whose payment was never confirmed. The customer may already have
 * paid, so staff must check the bank and then resolve it with `decideUpiReview` (money found: REFUND_PENDING,
 * nothing found: FAILED). It is a real status, not a note, so refund queues and reports can list these orders.
 */
export const REFUND_CHECK = 'REFUND_CHECK';

export type UpiReviewDecision =
  | {
      readonly ok: true;
      readonly patch: {
        readonly paymentStatus: 'PAID' | 'FAILED' | 'REFUND_PENDING';
        readonly orderStatus: string;
        readonly cancelledAt?: Date;
        readonly cancellationReason?: string;
      };
      /** Rejecting an order puts its stock back on the shelf. */
      readonly restoreStock: boolean;
    }
  | { readonly ok: false; readonly reason: string };

/**
 * Decides what confirming or rejecting a UPI payment does to an order.
 * Confirmed: payment becomes PAID and a PENDING order moves on to PROCESSING (as online-paid orders do).
 * Rejected: payment becomes FAILED and the order is cancelled so its stock is released.
 */
export function decideUpiReview(
  order: UpiReviewableOrder,
  outcome: UpiReviewOutcome,
  note: string | undefined,
  now: Date,
): UpiReviewDecision {
  if (order.paymentMethod.toUpperCase() !== UPI_METHOD) {
    return {
      ok: false,
      reason: 'Only UPI orders need their payment reviewed',
    };
  }
  const orderStatus = order.orderStatus.toUpperCase();
  if (
    orderStatus === 'CANCELLED' &&
    order.paymentStatus.toUpperCase() === REFUND_CHECK
  ) {
    // Already cancelled with its stock restored: the only open question is whether the money ever arrived.
    return {
      ok: true,
      restoreStock: false,
      patch: {
        paymentStatus: outcome === 'CONFIRMED' ? 'REFUND_PENDING' : 'FAILED',
        orderStatus: 'CANCELLED',
      },
    };
  }
  if (orderStatus === 'CANCELLED' || orderStatus === 'DELIVERED') {
    return {
      ok: false,
      reason: `This order is already ${orderStatus.toLowerCase()}`,
    };
  }
  if (order.paymentStatus.toUpperCase() !== 'PENDING') {
    return {
      ok: false,
      reason: 'This order’s payment has already been reviewed',
    };
  }

  if (outcome === 'CONFIRMED') {
    return {
      ok: true,
      restoreStock: false,
      patch: {
        paymentStatus: 'PAID',
        orderStatus: orderStatus === 'PENDING' ? 'PROCESSING' : orderStatus,
      },
    };
  }
  const cleanNote = note?.trim().slice(0, CANCELLATION_REASON_MAX_LENGTH);
  return {
    ok: true,
    restoreStock: true,
    patch: {
      paymentStatus: 'FAILED',
      orderStatus: 'CANCELLED',
      cancelledAt: now,
      cancellationReason: cleanNote
        ? cleanNote
        : 'UPI payment could not be verified',
    },
  };
}

const SHIPPING_STATUSES: readonly string[] = [
  'PROCESSING',
  'SHIPPED',
  'DELIVERED',
];

/**
 * A UPI order whose payment has not been confirmed may only be cancelled, not moved along the shipping flow.
 * Returns the message to show when the requested status change is not allowed, otherwise `undefined`.
 */
export function upiShippingBlock(
  order: UpiReviewableOrder,
  targetStatus: string,
): string | undefined {
  const blocked =
    order.paymentMethod.toUpperCase() === UPI_METHOD &&
    order.paymentStatus.toUpperCase() === 'PENDING' &&
    SHIPPING_STATUSES.includes(targetStatus.toUpperCase());
  return blocked
    ? 'Confirm the UPI payment before processing or shipping this order'
    : undefined;
}

/**
 * The payment status a cancelled order should move to, or `undefined` to leave it alone.
 * A khata order took no money, so cancelling it reverses the debt and nothing is left to refund (REVERSED).
 * Other paid orders owe a refund (REFUND_PENDING); an unconfirmed UPI order may have been paid, so it needs a check
 * (REFUND_CHECK). Every cancel path (customer, staff, review) goes through this one rule.
 */
export function paymentStatusAfterCancel(
  order: UpiReviewableOrder,
): string | undefined {
  const payment = order.paymentStatus.toUpperCase();
  if (payment === 'PAID') {
    return order.paymentMethod.toUpperCase() === KHATA_METHOD
      ? 'REVERSED'
      : 'REFUND_PENDING';
  }
  const unconfirmedUpi =
    order.paymentMethod.toUpperCase() === UPI_METHOD && payment === 'PENDING';
  return unconfirmedUpi ? REFUND_CHECK : undefined;
}

/** The `cancellation_reason` column holds 300 characters. */
export const CANCELLATION_REASON_MAX_LENGTH = 300;

/**
 * The reason to store when an order is cancelled, by the customer or by staff.
 *
 * A UPI order that was never confirmed may still have been paid (the customer pays first, staff confirm
 * later), so its reason ends with a note telling staff to check for a refund. The note is reserved room at
 * the end: a long reason is shortened instead of cutting the note off.
 */
export function cancellationReasonFor(
  reason: string,
  order: UpiReviewableOrder & { readonly paymentId: string | null },
): string {
  const clean = reason.trim();
  const unconfirmedUpi =
    order.paymentMethod.toUpperCase() === UPI_METHOD &&
    order.paymentStatus.toUpperCase() === 'PENDING';
  if (!unconfirmedUpi) return clean.slice(0, CANCELLATION_REASON_MAX_LENGTH);
  const note = ` (UPI ref ${order.paymentId ?? 'unknown'}: check whether to refund)`;
  return `${clean.slice(0, Math.max(0, CANCELLATION_REASON_MAX_LENGTH - note.length))}${note}`;
}
