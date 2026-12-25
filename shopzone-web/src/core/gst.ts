const r2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export interface GstSplit {
  /** The value before GST. */
  taxable: number;
  tax: number;
  /** What the customer pays. */
  total: number;
}

/**
 * Splits an amount into its value and its GST. `included`: the amount already holds the GST; otherwise the GST is added to
 * it. Rounds the same way as the API's `GstCalculatorService`, so the screen and the bill agree to the paisa.
 */
export function splitGst(amount: number, ratePct: number, included: boolean): GstSplit {
  const rate = Math.max(0, ratePct) / 100;
  if (included) {
    const total = r2(amount);
    const taxable = r2(total / (1 + rate));
    return { taxable, tax: r2(total - taxable), total };
  }
  const taxable = r2(amount);
  const tax = r2(taxable * rate);
  return { taxable, tax, total: r2(taxable + tax) };
}
