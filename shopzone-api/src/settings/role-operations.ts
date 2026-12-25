/**
 * What a custom role can be allowed to do inside each module it opens. Opening a module lets a person read it; every
 * other action, and every report or list that can be kept from them, has an id here.
 *
 * The same ids are in `shopzone-web/src/core/roleOperations.ts`, with the labels the owner sees. A spec
 * (`role-operations.spec.ts`) checks that both lists match and that every id is enforced by a route.
 */
export const ROLE_OPERATIONS = {
  pos: [
    'posBill.create',
    'posBill.update',
    'posBill.authorize',
    'posExchange.create',
    'posCustomer.create',
    'posCustomer.update',
  ],
  products: [
    'product.create',
    'product.update',
    'product.delete',
    'productPicture.update',
    'productPicture.delete',
  ],
  inventory: [
    'stockBatch.create',
    'stockAdjustment.create',
    'stockMovement.view',
  ],
  onlineStore: ['order.update', 'order.delete', 'orderPayment.authorize'],
  khata: ['khataReceipt.create', 'khataCorrection.authorize'],
  purchases: [
    'supplier.create',
    'supplier.update',
    'supplierLedger.view',
    'supplierPayment.create',
    'purchaseOrder.view',
    'purchaseOrder.create',
    'purchaseOrder.update',
    'purchaseBill.view',
    'purchaseBill.create',
  ],
  returns: ['returnRequest.authorize'],
  promos: [
    'coupon.create',
    'coupon.delete',
    'scheme.create',
    'scheme.delete',
    'gstDetails.update',
  ],
  analytics: [
    'profitReport.view',
    'gstReport.view',
    'balanceSheet.view',
    'ledgerBook.view',
    'einvoice.view',
    'einvoice.update',
    'gstr2a.view',
    'reorder.view',
    'expiryRescue.authorize',
  ],
} as const;

export type OperationModule = keyof typeof ROLE_OPERATIONS;
export type RoleOperation = (typeof ROLE_OPERATIONS)[OperationModule][number];

const MODULES = Object.keys(ROLE_OPERATIONS) as OperationModule[];

export const ALL_OPERATIONS: readonly RoleOperation[] = MODULES.flatMap(
  (module) => [...ROLE_OPERATIONS[module]],
);

export const isRoleOperation = (value: unknown): value is RoleOperation =>
  (ALL_OPERATIONS as readonly unknown[]).includes(value);

/**
 * The operations a role really has: those saved for it, in modules it can open. A role saved before operations existed
 * has no list (`undefined`) and keeps everything its modules allowed. Any other value that is not a list allows nothing.
 */
export function grantedOperations(
  saved: unknown,
  opens: (module: OperationModule) => boolean,
): RoleOperation[] {
  const all = MODULES.filter(opens).flatMap((module): RoleOperation[] => [
    ...ROLE_OPERATIONS[module],
  ]);
  if (saved === undefined) return all;
  const list: readonly unknown[] = Array.isArray(saved) ? saved : [];
  return all.filter((operation) => list.includes(operation));
}
