import { splitGst } from '../../core/gst';
import { formatINR, type PosBill, type PosCustomerProfile, type PosQuote, type Product } from '../../core/models';
import type { CartLine, UnitMode } from './types';

const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

/** The scheme or clearance discount quoted for a line; a quote for an older version of the bill is ignored. */
export const offerAt = (lines: CartLine[], offers: PosQuote['lines'], idx: number): PosQuote['lines'][number] | undefined =>
  offers[idx]?.productId === lines[idx]?.product.id ? offers[idx] : undefined;

/** The MRP, when that is what this sale is charged: a bill without a saved customer is a cash sale. Otherwise null. */
const cashSaleMrp = (p: Product, customer: PosCustomerProfile | null): number | null =>
  customer === null && p.mrp != null && p.mrp > 0 ? p.mrp : null;

/** Whether the rate already holds the GST. MRP always does, even when the product's own price is "GST extra". */
export const rateIncludesGst = (p: Product, customer: PosCustomerProfile | null): boolean =>
  cashSaleMrp(p, customer) !== null || (p.taxInclusive ?? true);

/** Said after a selling or wholesale price, so nobody has to guess about the tax. Empty for a product without GST. */
export const gstNote = (p: Product): string =>
  (p.gstRate ?? 0) > 0 ? ((p.taxInclusive ?? true) ? ' incl. GST' : ' + GST') : '';

/**
 * The rate a line starts at. Without a saved customer that is the MRP, whatever the quantity: wholesale prices need a
 * customer. A wholesale shop gets the wholesale price, any other customer gets it from the bulk quantity on. The cashier
 * can still change the rate on the line.
 */
export function effectiveRate(
  p: Product,
  qty: number,
  unitMode: UnitMode,
  customer: PosCustomerProfile | null,
): number {
  const cf = unitMode === 'SECONDARY' && (p.conversionFactor ?? 1) > 1 ? (p.conversionFactor ?? 1) : 1;
  const minBulk = p.minB2bQty ?? 1;
  const wholesale =
    customer !== null && (customer.role === 'B2B_BUYER' || (minBulk > 1 && qty * cf >= minBulk))
      ? p.wholesalePrice
      : null;
  return r2((cashSaleMrp(p, customer) ?? wholesale ?? p.price) * cf);
}

export interface BillTotals {
  grossSubtotal: number;
  taxableSubtotal: number;
  totalTax: number;
  /** Each line's GST, shown under its rate so it is clear the tax is included (or added). */
  lineTaxes: Array<{ rate: number; tax: number; inclusive: boolean }>;
  /** The lines added up, before rounding to whole rupees. */
  total: number;
  netPayable: number;
}

/** What the screen shows before the API is asked; the API's quote is checked again before money is taken. */
export function billTotals(
  lines: CartLine[],
  offers: PosQuote['lines'],
  couponDiscount: number,
  customer: PosCustomerProfile | null,
): BillTotals {
  const lineGrosses = lines.map((l, idx) =>
    Math.max(0, r2(l.unitPrice * l.qty - l.discountAmount - (offerAt(lines, offers, idx)?.offerDiscount ?? 0))),
  );
  const grossSubtotal = r2(lineGrosses.reduce((s, g) => s + g, 0));
  const cappedCoupon = Math.min(Math.max(0, r2(couponDiscount)), grossSubtotal);
  let remainingCoupon = cappedCoupon;
  let taxableSubtotal = 0;
  let totalTax = 0;
  const lineTaxes: Array<{ rate: number; tax: number; inclusive: boolean }> = [];
  let total = 0;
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
    const inclusive = rateIncludesGst(l.product, customer);
    const gst = splitGst(netAmount, rate, inclusive);
    lineTaxes[idx] = { rate, tax: gst.tax, inclusive };
    taxableSubtotal = r2(taxableSubtotal + gst.taxable);
    totalTax = r2(totalTax + gst.tax);
    total = r2(total + gst.total);
  });
  return { grossSubtotal, taxableSubtotal, totalTax, lineTaxes, total, netPayable: Math.max(0, Math.round(total)) };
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
