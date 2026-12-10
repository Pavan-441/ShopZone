/**
 * Helpers for paying the shop's own UPI id (the "UPI" payment method).
 *
 * The customer pays in their UPI app, then types the UPI reference (UTR) it shows. The API stores it with the
 * order as a pending payment; staff confirm it in the admin Orders page once the money is seen in the bank.
 */

export interface UpiLinkParams {
  upiId: string;
  payeeName: string;
  /** Amount in rupees. */
  amount: number;
  /** Shown to the customer and the shop in the UPI app, e.g. "ShopZone order". */
  note: string;
}

/**
 * A `upi://pay` deep link. On a phone it opens the customer's UPI app with the payee and amount filled in.
 * The `@` in the UPI id is left unescaped because some UPI apps do not decode `%40`.
 */
export function buildUpiLink({ upiId, payeeName, amount, note }: UpiLinkParams): string {
  const enc = encodeURIComponent;
  return `upi://pay?pa=${upiId.trim()}&pn=${enc(payeeName)}&am=${amount.toFixed(2)}&cu=INR&tn=${enc(note)}`;
}

const UPI_REFERENCE = /^[A-Za-z0-9]{12,22}$/;

/** True for a plausible UPI reference: 12-22 letters and digits (spaces are ignored). Mirrors the API check. */
export function isValidUpiReference(raw: string): boolean {
  return UPI_REFERENCE.test(raw.replace(/\s+/g, ''));
}
