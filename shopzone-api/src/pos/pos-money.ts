import { r2, sumBy } from '../common/money';

export const POS_PAYMENT_METHODS = [
  'CASH',
  'UPI',
  'CARD',
  'KHATA_CREDIT',
] as const;
export type PosPaymentMethod = (typeof POS_PAYMENT_METHODS)[number];
export const REFUND_METHODS = POS_PAYMENT_METHODS;

export interface Tender {
  readonly method: PosPaymentMethod;
  readonly amount: number;
  readonly referenceNo?: string;
}

/** A payment as it is stored: `amount` is what counts towards the bill, `tendered` the cash actually handed over. */
export interface AppliedPayment {
  readonly method: PosPaymentMethod;
  readonly amount: number;
  readonly tendered: number | null;
  readonly referenceNo: string | null;
}

export type Settlement =
  | {
      readonly ok: true;
      readonly payments: readonly AppliedPayment[];
      readonly paid: number;
      readonly khata: number;
      readonly change: number;
    }
  | { readonly ok: false; readonly reason: string };

const isKhata = (t: Tender): boolean => t.method === 'KHATA_CREDIT';

/**
 * Matches what the customer handed over to what is due, so the applied amounts always add up to exactly `total`.
 *
 * Only cash can be more than what is due: the rest is change and never counts as money in the drawer. UPI, card and khata
 * cannot exceed what is left to pay. Anything still unpaid goes on the khata of a saved customer.
 */
export function settle(
  total: number,
  tenders: readonly Tender[],
  hasCustomer: boolean,
): Settlement {
  const nonCash = sumBy(
    tenders.filter((t) => t.method !== 'CASH'),
    (t) => t.amount,
  );
  if (nonCash > r2(total)) {
    return {
      ok: false,
      reason: `UPI, card and khata amounts (${nonCash.toFixed(2)}) are more than the bill (${total.toFixed(2)})`,
    };
  }
  if (!hasCustomer && tenders.some(isKhata))
    return { ok: false, reason: 'Select a saved customer to use khata' };

  let cashDue = r2(total - nonCash);
  const payments: AppliedPayment[] = [];
  for (const t of tenders) {
    const applied =
      t.method === 'CASH' ? Math.min(cashDue, r2(t.amount)) : r2(t.amount);
    if (t.method === 'CASH') cashDue = r2(cashDue - applied);
    if (applied <= 0) continue;
    payments.push({
      method: t.method,
      amount: applied,
      tendered: t.method === 'CASH' ? r2(t.amount) : null,
      referenceNo: t.referenceNo?.trim() || null,
    });
  }

  if (cashDue > 0) {
    if (!hasCustomer) {
      const given = r2(total - cashDue);
      return {
        ok: false,
        reason: `Paid amount (${given.toFixed(2)}) is less than the bill total (${total.toFixed(2)}). Select a saved customer to put the rest on khata.`,
      };
    }
    payments.push({
      method: 'KHATA_CREDIT',
      amount: cashDue,
      tendered: null,
      referenceNo: 'Auto Baaki',
    });
  }

  const cashTendered = sumBy(
    tenders.filter((t) => t.method === 'CASH'),
    (t) => t.amount,
  );
  const cashApplied = sumBy(
    payments.filter((p) => p.method === 'CASH'),
    (p) => p.amount,
  );
  return {
    ok: true,
    payments,
    paid: sumBy(
      payments.filter((p) => p.method !== 'KHATA_CREDIT'),
      (p) => p.amount,
    ),
    khata: sumBy(
      payments.filter((p) => p.method === 'KHATA_CREDIT'),
      (p) => p.amount,
    ),
    change: r2(cashTendered - cashApplied),
  };
}

/**
 * How money owed back to a customer is split: it first reduces what this bill still has on khata, and only the rest is
 * given back by `method` (khata for the rest means an advance on the customer's account).
 */
export function splitRefund(
  amount: number,
  onKhata: number,
  method: PosPaymentMethod,
): ReadonlyArray<{ method: PosPaymentMethod; amount: number }> {
  const offKhata = r2(Math.min(amount, Math.max(0, onKhata)));
  const rest = r2(amount - offKhata);
  if (method === 'KHATA_CREDIT') return [{ method, amount: r2(amount) }];
  return [
    { method: 'KHATA_CREDIT' as const, amount: offKhata },
    { method, amount: rest },
  ].filter((part) => part.amount > 0);
}

/** Net amount per method over a bill's payment rows (refunds are negative rows). */
export function netByMethod(
  payments: ReadonlyArray<{ readonly method: string; readonly amount: number }>,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const p of payments)
    totals.set(p.method, r2((totals.get(p.method) ?? 0) + p.amount));
  return totals;
}

export interface BillLineFigures {
  readonly discountAmount: number;
  readonly taxableAmount: number;
  readonly taxAmount: number;
  readonly lineTotal: number;
  readonly cost: number;
}

/** Every money figure in a bill's header, worked out from its lines, so header and lines can never disagree. */
export function headerFigures(
  lines: readonly BillLineFigures[],
  interState: boolean,
) {
  const raw = sumBy(lines, (l) => l.lineTotal);
  const totalAmount = Math.round(raw);
  const tax = sumBy(lines, (l) => l.taxAmount);
  const cgstAmount = interState ? 0 : sumBy(lines, (l) => r2(l.taxAmount / 2));
  return {
    subtotal: sumBy(lines, (l) => l.taxableAmount),
    discountAmount: sumBy(lines, (l) => l.discountAmount),
    cgstAmount,
    sgstAmount: interState ? 0 : r2(tax - cgstAmount),
    igstAmount: interState ? tax : 0,
    roundOff: r2(totalAmount - raw),
    totalAmount,
    totalCost: sumBy(lines, (l) => l.cost),
  };
}

/** The part of a line that stays after `returned` of its `qty` units come back. */
export function remainingLine<
  T extends Omit<BillLineFigures, 'cost'> & { readonly qty: number },
>(line: T, returned: number) {
  const ratio = (line.qty - returned) / line.qty;
  const taxableAmount = r2(line.taxableAmount * ratio);
  const taxAmount = r2(line.taxAmount * ratio);
  return {
    qty: line.qty - returned,
    discountAmount: r2(line.discountAmount * ratio),
    taxableAmount,
    taxAmount,
    lineTotal: r2(taxableAmount + taxAmount),
  };
}
