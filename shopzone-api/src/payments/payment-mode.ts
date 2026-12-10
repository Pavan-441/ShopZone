/**
 * How the API treats online (Razorpay) payments. Set with the `PAYMENT_MODE` environment variable.
 *
 * - `sandbox`  – development only. Test payment ids (`pay_test_success_*`) are accepted without contacting
 *                Razorpay, so a "paid" order costs nothing. Never run a public deployment in this mode.
 * - `live`     – real money. Orders are created through the Razorpay API and every payment is verified
 *                by HMAC signature and checked against the order total before an order is accepted.
 * - `disabled` – online payments are switched off; Cash on Delivery, UPI and Khata keep working.
 *
 * When `PAYMENT_MODE` is not set the API runs as `disabled`, so a forgotten setting can never open the
 * free-order sandbox. Developers opt in explicitly with `PAYMENT_MODE=sandbox`. In production the boot guard
 * also refuses to start unless the mode is set to `live` or `disabled` (see `common/security/boot-security.ts`).
 */
export const PAYMENT_MODES = ['sandbox', 'live', 'disabled'] as const;

export type PaymentMode = (typeof PAYMENT_MODES)[number];

/** Used when `PAYMENT_MODE` is not set: fail closed. */
export const DEFAULT_PAYMENT_MODE: PaymentMode = 'disabled';

const isPaymentMode = (value: string): value is PaymentMode =>
  PAYMENT_MODES.some((mode) => mode === value);

/** Returns the mode named by `raw` (case-insensitive), or `undefined` when it is unset or not a known mode. */
export function parsePaymentMode(
  raw: string | undefined,
): PaymentMode | undefined {
  const value = raw?.trim().toLowerCase();
  return value !== undefined && isPaymentMode(value) ? value : undefined;
}
