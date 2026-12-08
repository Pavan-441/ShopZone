import { Global, Injectable } from '@nestjs/common';

export interface TaxLineInput {
  productId: number;
  unitPrice: number;
  quantity: number;
  gstRate: number;
  taxInclusive: boolean;
  lineDiscount?: number;
}

export interface TaxLineResult {
  productId: number;
  grossAmount: number;
  discountAmount: number;
  taxableAmount: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
}

export interface InvoiceTaxSummary {
  subtotalAmount: number;
  discountAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  roundOff: number;
  totalAmount: number;
  isInterState: boolean;
  lines: TaxLineResult[];
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

@Global()
@Injectable()
export class GstCalculatorService {
  /**
   * Computes GST split (CGST+SGST for intra-state or IGST for inter-state),
   * distributing order-level coupon discount proportionally across lines.
   */
  calculateInvoice(
    items: TaxLineInput[],
    storeStateCode: string,
    placeOfSupplyStateCode: string,
    orderDiscount = 0,
  ): InvoiceTaxSummary {
    const isInterState = storeStateCode.trim() !== placeOfSupplyStateCode.trim();

    const lineGrosses = items.map((i) => Math.max(0, r2(i.unitPrice * i.quantity - (i.lineDiscount ?? 0))));
    const totalGrossBeforeOrderDiscount = lineGrosses.reduce((s, g) => s + g, 0);
    const cappedOrderDiscount = Math.min(Math.max(0, r2(orderDiscount)), totalGrossBeforeOrderDiscount);

    let remainingDiscount = cappedOrderDiscount;
    const lines: TaxLineResult[] = items.map((item, idx) => {
      const baseGross = lineGrosses[idx];
      let orderShare = 0;
      if (cappedOrderDiscount > 0 && totalGrossBeforeOrderDiscount > 0) {
        orderShare =
          idx === items.length - 1
            ? r2(remainingDiscount)
            : r2((baseGross / totalGrossBeforeOrderDiscount) * cappedOrderDiscount);
        remainingDiscount = r2(remainingDiscount - orderShare);
      }

      const lineDiscountTotal = r2((item.lineDiscount ?? 0) + orderShare);
      const netAmount = Math.max(0, r2(baseGross - orderShare));
      const rate = Math.max(0, item.gstRate || 0);

      let taxableAmount: number;
      let taxAmount: number;
      let lineTotal: number;

      if (item.taxInclusive) {
        taxableAmount = rate > 0 ? r2(netAmount / (1 + rate / 100)) : netAmount;
        taxAmount = r2(netAmount - taxableAmount);
        lineTotal = netAmount;
      } else {
        taxableAmount = netAmount;
        taxAmount = rate > 0 ? r2(taxableAmount * (rate / 100)) : 0;
        lineTotal = r2(taxableAmount + taxAmount);
      }

      const cgstAmount = isInterState ? 0 : r2(taxAmount / 2);
      const sgstAmount = isInterState ? 0 : r2(taxAmount - cgstAmount);
      const igstAmount = isInterState ? taxAmount : 0;

      return {
        productId: item.productId,
        grossAmount: r2(item.unitPrice * item.quantity),
        discountAmount: lineDiscountTotal,
        taxableAmount,
        taxAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        lineTotal,
      };
    });

    const subtotalAmount = r2(lines.reduce((s, l) => s + l.taxableAmount, 0));
    const discountAmount = r2(lines.reduce((s, l) => s + l.discountAmount, 0));
    const cgstAmount = r2(lines.reduce((s, l) => s + l.cgstAmount, 0));
    const sgstAmount = r2(lines.reduce((s, l) => s + l.sgstAmount, 0));
    const igstAmount = r2(lines.reduce((s, l) => s + l.igstAmount, 0));
    const rawTotal = r2(lines.reduce((s, l) => s + l.lineTotal, 0));
    const totalAmount = Math.round(rawTotal);
    const roundOff = r2(totalAmount - rawTotal);

    return {
      subtotalAmount,
      discountAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      roundOff,
      totalAmount,
      isInterState,
      lines,
    };
  }
}
