import { GstCalculatorService } from './gst-calculator.service';

describe('GstCalculatorService', () => {
  const gst = new GstCalculatorService();

  it('splits intra-state tax-inclusive MRP into taxable + CGST + SGST', () => {
    const res = gst.calculateInvoice(
      [{ productId: 1, unitPrice: 118, quantity: 1, gstRate: 18, taxInclusive: true }],
      '36',
      '36',
    );
    expect(res.isInterState).toBe(false);
    expect(res.subtotalAmount).toBe(100);
    expect(res.cgstAmount).toBe(9);
    expect(res.sgstAmount).toBe(9);
    expect(res.igstAmount).toBe(0);
    expect(res.totalAmount).toBe(118);
  });

  it('calculates inter-state IGST on tax-exclusive items with coupon discount', () => {
    const res = gst.calculateInvoice(
      [{ productId: 1, unitPrice: 500, quantity: 2, gstRate: 12, taxInclusive: false }],
      '36',
      '27',
      100,
    );
    // (1000 - 100) = 900 taxable; 12% IGST = 108; total = 1008
    expect(res.isInterState).toBe(true);
    expect(res.subtotalAmount).toBe(900);
    expect(res.discountAmount).toBe(100);
    expect(res.igstAmount).toBe(108);
    expect(res.cgstAmount).toBe(0);
    expect(res.totalAmount).toBe(1008);
  });

  it('computes roundOff to nearest rupee', () => {
    const res = gst.calculateInvoice(
      [{ productId: 1, unitPrice: 50.4, quantity: 1, gstRate: 0, taxInclusive: true }],
      '36',
      '36',
    );
    expect(res.totalAmount).toBe(50);
    expect(res.roundOff).toBe(-0.4);
  });
});
