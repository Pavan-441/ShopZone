import { r2 } from '../common/money';

/** Where a sale happens, as schemes and coupons name it. */
export type SaleChannel = 'B2C' | 'B2B' | 'POS';

export interface SchemeInput {
  readonly name: string;
  readonly productId: number | null;
  readonly category: string | null;
  readonly ruleType: string;
  readonly minQty: number;
  readonly freeQty: number;
  readonly discountPct: number;
  readonly channel: string;
  readonly validFrom: Date | null;
  readonly validTo: Date | null;
}

/** A sellable batch, in the order it will be sold (first expiry first). */
export interface OfferBatch {
  readonly availableQty: number;
  readonly sellingPrice: number;
  readonly isClearance: boolean;
  readonly clearanceDiscountPct: number;
}

export interface OfferLine {
  readonly productId: number;
  readonly category: string | null;
  readonly unitPrice: number;
  readonly quantity: number;
  readonly batches: readonly OfferBatch[];
}

export interface LineOffer {
  /** Rupees taken off the line before tax. */
  readonly discount: number;
  /** What the customer is told, for example `Clearance price`. */
  readonly label: string | null;
}

const NO_OFFER: LineOffer = { discount: 0, label: null };

/** The advertised price of a clearance unit; the storefront's deals and the checkout both use this one rule. */
export const clearancePrice = (
  sellingPrice: number,
  discountPct: number,
): number => r2(sellingPrice * (1 - Math.min(100, discountPct) / 100));

const sameText = (a: string | null, b: string | null): boolean =>
  (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

function schemeApplies(
  scheme: SchemeInput,
  line: OfferLine,
  channel: SaleChannel,
  now: Date,
): boolean {
  if (scheme.channel !== 'ALL' && scheme.channel !== channel) return false;
  if (scheme.validFrom && now < scheme.validFrom) return false;
  if (scheme.validTo && now > scheme.validTo) return false;
  if (scheme.productId !== null) return scheme.productId === line.productId;
  return scheme.category?.trim()
    ? sameText(scheme.category, line.category)
    : true;
}

/**
 * QTY_SLAB_DISCOUNT: `minQty` or more units get `discountPct` off the line.
 * BUY_X_GET_Y: in every group of `minQty + freeQty` units, `freeQty` are free. The free units are among those in the cart
 * or bill, so with "buy 2 get 1" a customer who takes 3 pays for 2.
 */
function schemeDiscount(scheme: SchemeInput, line: OfferLine): number {
  if (scheme.ruleType === 'BUY_X_GET_Y') {
    const group = scheme.minQty + scheme.freeQty;
    if (scheme.freeQty <= 0 || group <= 0) return 0;
    return r2(
      Math.floor(line.quantity / group) * scheme.freeQty * line.unitPrice,
    );
  }
  if (line.quantity < scheme.minQty) return 0;
  return r2(
    line.unitPrice *
      line.quantity *
      (Math.min(100, Math.max(0, scheme.discountPct)) / 100),
  );
}

/** The clearance price applies to the units that will come out of clearance batches, and only when it is lower. */
function clearanceDiscount(line: OfferLine): number {
  let left = line.quantity;
  let discount = 0;
  for (const batch of line.batches) {
    if (left <= 0) break;
    const units = Math.min(left, batch.availableQty);
    left -= units;
    if (!batch.isClearance) continue;
    const price = clearancePrice(
      batch.sellingPrice > 0 ? batch.sellingPrice : line.unitPrice,
      batch.clearanceDiscountPct,
    );
    discount += units * Math.max(0, line.unitPrice - price);
  }
  return r2(discount);
}

/** The best single offer for a line: offers never add up (the larger of scheme and clearance wins). */
export function bestOffer(
  line: OfferLine,
  schemes: readonly SchemeInput[],
  channel: SaleChannel,
  now: Date,
): LineOffer {
  const offers: LineOffer[] = [
    { discount: clearanceDiscount(line), label: 'Clearance price' },
    ...schemes
      .filter((scheme) => schemeApplies(scheme, line, channel, now))
      .map((scheme) => ({
        discount: schemeDiscount(scheme, line),
        label: scheme.name,
      })),
  ];
  return offers.reduce(
    (best, offer) => (offer.discount > best.discount ? offer : best),
    NO_OFFER,
  );
}
