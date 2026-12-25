import type { PosBillItem, PosPayment } from '../core/models';

/**
 * Pure helpers for the 80mm receipt: formatting and the per-rate GST split. No React, no I/O, so the layout code stays
 * a plain rendering of these results.
 */

const moneyFormat = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

/** `1,234.50`: no currency symbol, because many thermal fonts cannot print it and the header says the amounts are in rupees. */
export function formatMoney(amount: number): string {
  return moneyFormat.format(Number.isFinite(amount) ? amount : 0);
}

/** Whole numbers stay whole (`2`); weights keep up to three decimals without trailing zeros (`1.25`). */
export function formatQty(qty: number): string {
  return String(Math.round(qty * 1000) / 1000);
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

/** `10/12/2026 21:05`: the same on every browser and locale, which `toLocaleString` is not. Empty for an unreadable date. */
export function formatReceiptDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function paymentLabel(method: PosPayment['method']): string {
  switch (method) {
    case 'CASH':
      return 'Cash';
    case 'UPI':
      return 'UPI';
    case 'CARD':
      return 'Card';
    case 'LOYALTY':
      return 'Loyalty points';
    case 'KHATA_CREDIT':
      return 'On credit (Credit Account)';
  }
}

export interface GstRateRow {
  rate: number;
  taxable: number;
  cgst: number;
  sgst: number;
  igst: number;
}

/**
 * One row per GST rate: the taxable value and the tax on it, split into CGST + SGST (within the state) or IGST
 * (between states). CGST takes the rounded half and SGST the rest, so the two always add up to the line's tax.
 */
export function summariseGst(items: readonly PosBillItem[], interState: boolean): GstRateRow[] {
  const byRate = items.reduce<Map<number, { taxable: number; tax: number }>>((groups, item) => {
    const current = groups.get(item.gstRate) ?? { taxable: 0, tax: 0 };
    groups.set(item.gstRate, {
      taxable: current.taxable + item.taxableAmount,
      tax: current.tax + item.taxAmount,
    });
    return groups;
  }, new Map());

  return [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([rate, { taxable, tax }]) => {
      const cgst = interState ? 0 : round2(tax / 2);
      return {
        rate,
        taxable: round2(taxable),
        cgst,
        sgst: interState ? 0 : round2(tax - cgst),
        igst: interState ? round2(tax) : 0,
      };
    });
}

export function totalUnits(items: readonly PosBillItem[]): number {
  return Math.round(items.reduce((sum, item) => sum + item.qty, 0) * 1000) / 1000;
}
