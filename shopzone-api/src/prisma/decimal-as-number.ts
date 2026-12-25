import { Prisma } from '@prisma/client';

/**
 * Money is stored as exact DECIMAL columns, but the rest of the code and every API response work with plain numbers.
 * This client extension turns each Decimal field back into a number as it is read, so the change of column type is
 * invisible to services and to the apps. It is written out field by field so the types follow;
 * `decimal-as-number.spec.ts` fails if a Decimal field is added to the schema without being listed here.
 *
 * Aggregates (`_sum`, `_avg`) and raw SQL are not covered by result extensions: convert those with `toNumber`.
 */
type Dec = Prisma.Decimal;

/**
 * A generated Prisma row type as this client actually returns it: every Decimal is a number. Use it wherever code
 * names a model type from `@prisma/client` (for example `Numeric<Prisma.OrderGetPayload<...>>`).
 */
export type Numeric<T> = T extends Dec
  ? number
  : T extends Date | bigint | Uint8Array
    ? T
    : T extends ReadonlyArray<infer U>
      ? Numeric<U>[]
      : T extends object
        ? { [K in keyof T]: Numeric<T[K]> }
        : T;
const num = (value: Dec): number => value.toNumber();
const numOrNull = (value: Dec | null): number | null =>
  value === null ? null : value.toNumber();

/** A Decimal (or number, or null) from an aggregate or a raw query, as a plain number. */
export function toNumber(
  value: Dec | number | bigint | string | null | undefined,
): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'bigint') return Number(value);
  if (typeof value === 'string') return Number(value);
  return value.toNumber();
}

export const decimalAsNumber = Prisma.defineExtension({
  name: 'decimal-as-number',
  result: {
    user: {
      creditLimit: {
        needs: { creditLimit: true },
        compute: (r: { creditLimit: Dec }) => num(r.creditLimit),
      },
      currentBalance: {
        needs: { currentBalance: true },
        compute: (r: { currentBalance: Dec }) => num(r.currentBalance),
      },
    },
    product: {
      price: {
        needs: { price: true },
        compute: (r: { price: Dec }) => num(r.price),
      },
      wholesalePrice: {
        needs: { wholesalePrice: true },
        compute: (r: { wholesalePrice: Dec | null }) =>
          numOrNull(r.wholesalePrice),
      },
      gstRate: {
        needs: { gstRate: true },
        compute: (r: { gstRate: Dec }) => num(r.gstRate),
      },
      mrp: {
        needs: { mrp: true },
        compute: (r: { mrp: Dec | null }) => numOrNull(r.mrp),
      },
    },
    productBatch: {
      purchaseRate: {
        needs: { purchaseRate: true },
        compute: (r: { purchaseRate: Dec }) => num(r.purchaseRate),
      },
      mrp: { needs: { mrp: true }, compute: (r: { mrp: Dec }) => num(r.mrp) },
      sellingPrice: {
        needs: { sellingPrice: true },
        compute: (r: { sellingPrice: Dec }) => num(r.sellingPrice),
      },
      clearanceDiscountPct: {
        needs: { clearanceDiscountPct: true },
        compute: (r: { clearanceDiscountPct: Dec }) =>
          num(r.clearanceDiscountPct),
      },
    },
    order: {
      subtotalAmount: {
        needs: { subtotalAmount: true },
        compute: (r: { subtotalAmount: Dec | null }) =>
          numOrNull(r.subtotalAmount),
      },
      discountAmount: {
        needs: { discountAmount: true },
        compute: (r: { discountAmount: Dec }) => num(r.discountAmount),
      },
      cgstAmount: {
        needs: { cgstAmount: true },
        compute: (r: { cgstAmount: Dec }) => num(r.cgstAmount),
      },
      sgstAmount: {
        needs: { sgstAmount: true },
        compute: (r: { sgstAmount: Dec }) => num(r.sgstAmount),
      },
      igstAmount: {
        needs: { igstAmount: true },
        compute: (r: { igstAmount: Dec }) => num(r.igstAmount),
      },
      roundOff: {
        needs: { roundOff: true },
        compute: (r: { roundOff: Dec }) => num(r.roundOff),
      },
      totalAmount: {
        needs: { totalAmount: true },
        compute: (r: { totalAmount: Dec }) => num(r.totalAmount),
      },
    },
    orderItem: {
      productPrice: {
        needs: { productPrice: true },
        compute: (r: { productPrice: Dec }) => num(r.productPrice),
      },
      gstRate: {
        needs: { gstRate: true },
        compute: (r: { gstRate: Dec }) => num(r.gstRate),
      },
      taxableAmount: {
        needs: { taxableAmount: true },
        compute: (r: { taxableAmount: Dec | null }) =>
          numOrNull(r.taxableAmount),
      },
      taxAmount: {
        needs: { taxAmount: true },
        compute: (r: { taxAmount: Dec }) => num(r.taxAmount),
      },
      discountAmount: {
        needs: { discountAmount: true },
        compute: (r: { discountAmount: Dec }) => num(r.discountAmount),
      },
      subtotal: {
        needs: { subtotal: true },
        compute: (r: { subtotal: Dec }) => num(r.subtotal),
      },
      costPriceSnapshot: {
        needs: { costPriceSnapshot: true },
        compute: (r: { costPriceSnapshot: Dec | null }) =>
          numOrNull(r.costPriceSnapshot),
      },
    },
    orderItemBatchAllocation: {
      unitCost: {
        needs: { unitCost: true },
        compute: (r: { unitCost: Dec }) => num(r.unitCost),
      },
    },
    supplier: {
      currentPayable: {
        needs: { currentPayable: true },
        compute: (r: { currentPayable: Dec }) => num(r.currentPayable),
      },
    },
    purchaseOrder: {
      totalEstimated: {
        needs: { totalEstimated: true },
        compute: (r: { totalEstimated: Dec }) => num(r.totalEstimated),
      },
    },
    purchaseOrderItem: {
      expectedRate: {
        needs: { expectedRate: true },
        compute: (r: { expectedRate: Dec }) => num(r.expectedRate),
      },
    },
    purchaseBill: {
      subtotal: {
        needs: { subtotal: true },
        compute: (r: { subtotal: Dec }) => num(r.subtotal),
      },
      cgstAmount: {
        needs: { cgstAmount: true },
        compute: (r: { cgstAmount: Dec }) => num(r.cgstAmount),
      },
      sgstAmount: {
        needs: { sgstAmount: true },
        compute: (r: { sgstAmount: Dec }) => num(r.sgstAmount),
      },
      igstAmount: {
        needs: { igstAmount: true },
        compute: (r: { igstAmount: Dec }) => num(r.igstAmount),
      },
      discountAmount: {
        needs: { discountAmount: true },
        compute: (r: { discountAmount: Dec }) => num(r.discountAmount),
      },
      totalAmount: {
        needs: { totalAmount: true },
        compute: (r: { totalAmount: Dec }) => num(r.totalAmount),
      },
      paidAmount: {
        needs: { paidAmount: true },
        compute: (r: { paidAmount: Dec }) => num(r.paidAmount),
      },
    },
    purchaseBillItem: {
      purchaseRate: {
        needs: { purchaseRate: true },
        compute: (r: { purchaseRate: Dec }) => num(r.purchaseRate),
      },
      mrp: { needs: { mrp: true }, compute: (r: { mrp: Dec }) => num(r.mrp) },
      sellingPrice: {
        needs: { sellingPrice: true },
        compute: (r: { sellingPrice: Dec }) => num(r.sellingPrice),
      },
      gstRate: {
        needs: { gstRate: true },
        compute: (r: { gstRate: Dec }) => num(r.gstRate),
      },
      taxAmount: {
        needs: { taxAmount: true },
        compute: (r: { taxAmount: Dec }) => num(r.taxAmount),
      },
      lineTotal: {
        needs: { lineTotal: true },
        compute: (r: { lineTotal: Dec }) => num(r.lineTotal),
      },
    },
    partyLedger: {
      amount: {
        needs: { amount: true },
        compute: (r: { amount: Dec }) => num(r.amount),
      },
      balanceAfter: {
        needs: { balanceAfter: true },
        compute: (r: { balanceAfter: Dec }) => num(r.balanceAfter),
      },
    },
    storeSettings: {
      monthlyRent: {
        needs: { monthlyRent: true },
        compute: (r: { monthlyRent: Dec }) => num(r.monthlyRent),
      },
    },
    coupon: {
      value: {
        needs: { value: true },
        compute: (r: { value: Dec }) => num(r.value),
      },
      minOrderAmount: {
        needs: { minOrderAmount: true },
        compute: (r: { minOrderAmount: Dec }) => num(r.minOrderAmount),
      },
      maxDiscount: {
        needs: { maxDiscount: true },
        compute: (r: { maxDiscount: Dec | null }) => numOrNull(r.maxDiscount),
      },
    },
    schemeRule: {
      discountPct: {
        needs: { discountPct: true },
        compute: (r: { discountPct: Dec }) => num(r.discountPct),
      },
    },
    posShift: {
      openingCash: {
        needs: { openingCash: true },
        compute: (r: { openingCash: Dec }) => num(r.openingCash),
      },
      expectedCash: {
        needs: { expectedCash: true },
        compute: (r: { expectedCash: Dec | null }) => numOrNull(r.expectedCash),
      },
      actualCash: {
        needs: { actualCash: true },
        compute: (r: { actualCash: Dec | null }) => numOrNull(r.actualCash),
      },
      variance: {
        needs: { variance: true },
        compute: (r: { variance: Dec | null }) => numOrNull(r.variance),
      },
    },
    posBill: {
      subtotal: {
        needs: { subtotal: true },
        compute: (r: { subtotal: Dec }) => num(r.subtotal),
      },
      discountAmount: {
        needs: { discountAmount: true },
        compute: (r: { discountAmount: Dec }) => num(r.discountAmount),
      },
      cgstAmount: {
        needs: { cgstAmount: true },
        compute: (r: { cgstAmount: Dec }) => num(r.cgstAmount),
      },
      sgstAmount: {
        needs: { sgstAmount: true },
        compute: (r: { sgstAmount: Dec }) => num(r.sgstAmount),
      },
      igstAmount: {
        needs: { igstAmount: true },
        compute: (r: { igstAmount: Dec }) => num(r.igstAmount),
      },
      roundOff: {
        needs: { roundOff: true },
        compute: (r: { roundOff: Dec }) => num(r.roundOff),
      },
      totalAmount: {
        needs: { totalAmount: true },
        compute: (r: { totalAmount: Dec }) => num(r.totalAmount),
      },
      paidAmount: {
        needs: { paidAmount: true },
        compute: (r: { paidAmount: Dec }) => num(r.paidAmount),
      },
      dueAmount: {
        needs: { dueAmount: true },
        compute: (r: { dueAmount: Dec }) => num(r.dueAmount),
      },
      totalCost: {
        needs: { totalCost: true },
        compute: (r: { totalCost: Dec }) => num(r.totalCost),
      },
    },
    posBillItemAllocation: {
      unitCost: {
        needs: { unitCost: true },
        compute: (r: { unitCost: Dec }) => num(r.unitCost),
      },
    },
    posBillItem: {
      manualDiscount: {
        needs: { manualDiscount: true },
        compute: (r: { manualDiscount: Dec | null }) =>
          numOrNull(r.manualDiscount),
      },
      mrp: {
        needs: { mrp: true },
        compute: (r: { mrp: Dec | null }) => numOrNull(r.mrp),
      },
      unitPrice: {
        needs: { unitPrice: true },
        compute: (r: { unitPrice: Dec }) => num(r.unitPrice),
      },
      discountAmount: {
        needs: { discountAmount: true },
        compute: (r: { discountAmount: Dec }) => num(r.discountAmount),
      },
      gstRate: {
        needs: { gstRate: true },
        compute: (r: { gstRate: Dec }) => num(r.gstRate),
      },
      taxableAmount: {
        needs: { taxableAmount: true },
        compute: (r: { taxableAmount: Dec }) => num(r.taxableAmount),
      },
      taxAmount: {
        needs: { taxAmount: true },
        compute: (r: { taxAmount: Dec }) => num(r.taxAmount),
      },
      lineTotal: {
        needs: { lineTotal: true },
        compute: (r: { lineTotal: Dec }) => num(r.lineTotal),
      },
      unitCost: {
        needs: { unitCost: true },
        compute: (r: { unitCost: Dec }) => num(r.unitCost),
      },
    },
    posPayment: {
      tenderedAmount: {
        needs: { tenderedAmount: true },
        compute: (r: { tenderedAmount: Dec | null }) =>
          numOrNull(r.tenderedAmount),
      },
      amount: {
        needs: { amount: true },
        compute: (r: { amount: Dec }) => num(r.amount),
      },
    },
    returnRequest: {
      refundAmount: {
        needs: { refundAmount: true },
        compute: (r: { refundAmount: Dec }) => num(r.refundAmount),
      },
    },
    returnItem: {
      refundLineAmount: {
        needs: { refundLineAmount: true },
        compute: (r: { refundLineAmount: Dec }) => num(r.refundLineAmount),
      },
    },
  },
});

/** Every Decimal field this extension converts, by model, for the coverage test. */
export const CONVERTED_DECIMAL_FIELDS: Readonly<
  Record<string, readonly string[]>
> = {
  User: ['creditLimit', 'currentBalance'],
  Product: ['price', 'wholesalePrice', 'gstRate', 'mrp'],
  ProductBatch: ['purchaseRate', 'mrp', 'sellingPrice', 'clearanceDiscountPct'],
  Order: [
    'subtotalAmount',
    'discountAmount',
    'cgstAmount',
    'sgstAmount',
    'igstAmount',
    'roundOff',
    'totalAmount',
  ],
  OrderItem: [
    'productPrice',
    'gstRate',
    'taxableAmount',
    'taxAmount',
    'discountAmount',
    'subtotal',
    'costPriceSnapshot',
  ],
  OrderItemBatchAllocation: ['unitCost'],
  Supplier: ['currentPayable'],
  PurchaseOrder: ['totalEstimated'],
  PurchaseOrderItem: ['expectedRate'],
  PurchaseBill: [
    'subtotal',
    'cgstAmount',
    'sgstAmount',
    'igstAmount',
    'discountAmount',
    'totalAmount',
    'paidAmount',
  ],
  PurchaseBillItem: [
    'purchaseRate',
    'mrp',
    'sellingPrice',
    'gstRate',
    'taxAmount',
    'lineTotal',
  ],
  PartyLedger: ['amount', 'balanceAfter'],
  StoreSettings: ['monthlyRent'],
  Coupon: ['value', 'minOrderAmount', 'maxDiscount'],
  SchemeRule: ['discountPct'],
  PosShift: ['openingCash', 'expectedCash', 'actualCash', 'variance'],
  PosBill: [
    'subtotal',
    'discountAmount',
    'cgstAmount',
    'sgstAmount',
    'igstAmount',
    'roundOff',
    'totalAmount',
    'paidAmount',
    'dueAmount',
    'totalCost',
  ],
  PosBillItem: [
    'manualDiscount',
    'mrp',
    'unitPrice',
    'discountAmount',
    'gstRate',
    'taxableAmount',
    'taxAmount',
    'lineTotal',
    'unitCost',
  ],
  PosPayment: ['amount', 'tenderedAmount'],
  PosBillItemAllocation: ['unitCost'],
  ReturnRequest: ['refundAmount'],
  ReturnItem: ['refundLineAmount'],
};
