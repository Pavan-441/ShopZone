import { formatINR, type PosBill, type PosCustomerProfile, type PosQuote, type Product } from '../../core/models';
import type { CartLine, CustomerMode, UnitMode } from './types';

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/** The scheme or clearance discount quoted for a line; a quote for an older version of the bill is ignored. */
export const offerAt = (lines: CartLine[], offers: PosQuote['lines'], idx: number): PosQuote['lines'][number] | undefined =>
  offers[idx]?.productId === lines[idx]?.product.id ? offers[idx] : undefined;

export function effectiveRate(
  p: Product,
  qty: number,
  unitMode: UnitMode,
  profile: PosCustomerProfile | null,
  mode: CustomerMode,
): number {
  const cf = unitMode === 'SECONDARY' && (p.conversionFactor ?? 1) > 1 ? (p.conversionFactor ?? 1) : 1;
  // Walk-in cash sale (no customer profile): the rate starts at MRP and wholesale prices never apply, even for
  // bulk quantities. The cashier can still lower the rate on the line.
  if (!profile && mode === 'walkin') {
    const perUnit = p.mrp != null && p.mrp > 0 ? p.mrp : p.price;
    return Math.round(perUnit * cf * 100) / 100;
  }
  const effectiveUnits = qty * cf;
  const minBulk = p.minB2bQty ?? 1;
  const qualifiesWholesale =
    p.wholesalePrice != null &&
    (profile?.role === 'B2B_BUYER' || (minBulk > 1 && effectiveUnits >= minBulk));
  const perBaseUnit = qualifiesWholesale && p.wholesalePrice != null ? p.wholesalePrice : p.price;
  return Math.round(perBaseUnit * cf * 100) / 100;
}

export interface BillTotals {
  grossSubtotal: number;
  taxableSubtotal: number;
  totalTax: number;
  /** Each line's GST, shown under its rate so it is clear the tax is included (or added). */
  lineTaxes: Array<{ rate: number; tax: number; inclusive: boolean }>;
  netPayable: number;
}

/** What the screen shows before the API is asked; the API's quote is checked again before money is taken. */
export function billTotals(lines: CartLine[], offers: PosQuote['lines'], couponDiscount: number): BillTotals {
  const lineGrosses = lines.map((l, idx) =>
    Math.max(0, r2(l.unitPrice * l.qty - l.discountAmount - (offerAt(lines, offers, idx)?.offerDiscount ?? 0))),
  );
  const grossSubtotal = r2(lineGrosses.reduce((s, g) => s + g, 0));
  const cappedCoupon = Math.min(Math.max(0, r2(couponDiscount)), grossSubtotal);
  let remainingCoupon = cappedCoupon;
  let taxableSubtotal = 0;
  let totalTax = 0;
  const lineTaxes: Array<{ rate: number; tax: number; inclusive: boolean }> = [];
  let rawGrandTotal = 0;
  lines.forEach((l, idx) => {
    const baseGross = lineGrosses[idx];
    const orderShare =
      cappedCoupon > 0 && grossSubtotal > 0
        ? idx === lines.length - 1
          ? r2(remainingCoupon)
          : r2((baseGross / grossSubtotal) * cappedCoupon)
        : 0;
    remainingCoupon = r2(remainingCoupon - orderShare);
    const netAmount = Math.max(0, r2(baseGross - orderShare));
    const rate = Math.max(0, l.product.gstRate ?? 0);
    const inclusive = l.product.taxInclusive ?? true;
    const taxable = inclusive ? (rate > 0 ? r2(netAmount / (1 + rate / 100)) : netAmount) : netAmount;
    const tax = inclusive ? r2(netAmount - taxable) : rate > 0 ? r2(taxable * (rate / 100)) : 0;
    const lineTotal = inclusive ? netAmount : r2(taxable + tax);
    lineTaxes[idx] = { rate, tax, inclusive };
    taxableSubtotal = r2(taxableSubtotal + taxable);
    totalTax = r2(totalTax + tax);
    rawGrandTotal = r2(rawGrandTotal + lineTotal);
  });
  return { grossSubtotal, taxableSubtotal, totalTax, lineTaxes, netPayable: Math.max(0, Math.round(rawGrandTotal)) };
}

export function buildWhatsAppUrl(bill: PosBill, storeName: string | undefined): string {
  const store = storeName || 'ShopZone';
  const paid = bill.paidAmount ?? Math.max(0, bill.totalAmount - (bill.dueAmount ?? 0));
  const due = bill.dueAmount ?? 0;
  const linesText = [
    `*${store}*`,
    `Bill No: ${bill.billNumber}`,
    `Total: ${formatINR(bill.totalAmount)}`,
    `Paid: ${formatINR(paid)}`,
    due > 0 ? `Balance Due: ${formatINR(due)}` : 'Status: Paid in Full',
    'Thank you for shopping with us!',
  ].join('\n');
  const digits = (bill.customerPhone || '').replace(/\D/g, '');
  const phone = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${phone}?text=${encodeURIComponent(linesText)}`;
}
