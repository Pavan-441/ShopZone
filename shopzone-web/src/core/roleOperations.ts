import type { StaffModuleFlags, StaffRoleKey } from './models';

/** The columns of the permission grid, in the order shown. */
export const PERMISSION_ACTIONS = ['view', 'create', 'update', 'delete', 'authorize'] as const;
export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export const ACTION_LABELS: Record<PermissionAction, string> = {
  view: 'View',
  create: 'Create',
  update: 'Edit',
  delete: 'Delete',
  authorize: 'Approve',
};

interface PermissionRow {
  readonly label: string;
  /** Says what a box means where its column name alone does not. */
  readonly hint?: string;
  /** The operation behind each box; a column without one has no box. */
  readonly ops: Partial<Record<PermissionAction, string>>;
}

/**
 * What a custom role can be allowed to do in each module, as the owner sees it. The API enforces the same ids
 * (`shopzone-api/src/settings/role-operations.ts`), and a spec there checks that both lists match.
 */
export const PERMISSION_ROWS = {
  pos: [
    {
      label: 'Bills and shifts',
      hint: 'Create: bill, hold, open and close a shift. Edit: change a completed bill. Approve: void a completed bill.',
      ops: { create: 'posBill.create', update: 'posBill.update', authorize: 'posBill.authorize' },
    },
    { label: 'Exchanges', ops: { create: 'posExchange.create' } },
    { label: 'Customer profiles', ops: { create: 'posCustomer.create', update: 'posCustomer.update' } },
  ],
  products: [
    {
      label: 'Products',
      hint: 'Edit also covers the Active and Online switches.',
      ops: { create: 'product.create', update: 'product.update', delete: 'product.delete' },
    },
    { label: 'Pictures', hint: 'Edit: add or replace.', ops: { update: 'productPicture.update', delete: 'productPicture.delete' } },
  ],
  inventory: [
    { label: 'Batches', ops: { create: 'stockBatch.create' } },
    { label: 'Stock adjustments', ops: { create: 'stockAdjustment.create' } },
    { label: 'Stock movements', ops: { view: 'stockMovement.view' } },
  ],
  onlineStore: [
    {
      label: 'Orders',
      hint: 'Edit: move an order along. Delete: cancel it.',
      ops: { update: 'order.update', delete: 'order.delete' },
    },
    { label: 'UPI payments', hint: 'Confirm or reject. Shop Managers only.', ops: { authorize: 'orderPayment.authorize' } },
  ],
  khata: [
    { label: 'Payments received', hint: 'Shop Managers and Cashiers only.', ops: { create: 'khataReceipt.create' } },
    { label: 'Balance corrections', hint: 'Shop Managers only.', ops: { authorize: 'khataCorrection.authorize' } },
  ],
  purchases: [
    { label: 'Suppliers', ops: { create: 'supplier.create', update: 'supplier.update' } },
    { label: 'Supplier ledger', ops: { view: 'supplierLedger.view' } },
    { label: 'Supplier payments', ops: { create: 'supplierPayment.create' } },
    {
      label: 'Purchase orders',
      hint: 'Edit: mark as sent.',
      ops: { view: 'purchaseOrder.view', create: 'purchaseOrder.create', update: 'purchaseOrder.update' },
    },
    { label: 'Purchase bills (GRN)', ops: { view: 'purchaseBill.view', create: 'purchaseBill.create' } },
  ],
  returns: [{ label: 'Return requests', hint: 'Approve, reject or complete.', ops: { authorize: 'returnRequest.authorize' } }],
  promos: [
    { label: 'Coupons', ops: { create: 'coupon.create', delete: 'coupon.delete' } },
    { label: 'Schemes', ops: { create: 'scheme.create', delete: 'scheme.delete' } },
    { label: 'Store GST details', hint: 'Shop Managers only.', ops: { update: 'gstDetails.update' } },
  ],
  analytics: [
    { label: 'Profit & loss', ops: { view: 'profitReport.view' } },
    { label: 'GST report', ops: { view: 'gstReport.view' } },
    {
      label: 'E-invoices',
      hint: 'In the GST report. Edit: save portal numbers, Shop Managers only.',
      ops: { view: 'einvoice.view', update: 'einvoice.update' },
    },
    { label: 'Balance sheet', ops: { view: 'balanceSheet.view' } },
    { label: 'Ledger book', ops: { view: 'ledgerBook.view' } },
    { label: 'GSTR-2A reconcile', ops: { view: 'gstr2a.view' } },
    { label: 'Reorder suggestions', hint: 'On the Dashboard, for Shop Managers.', ops: { view: 'reorder.view' } },
    { label: 'Expiry rescue', hint: 'On the Dashboard, for Shop Managers.', ops: { authorize: 'expiryRescue.authorize' } },
  ],
} as const satisfies Partial<Record<keyof StaffModuleFlags, readonly PermissionRow[]>>;

export type PermissionModule = keyof typeof PERMISSION_ROWS;
type ValueOf<T> = T extends unknown ? T[keyof T] : never;
export type RoleOperation = ValueOf<(typeof PERMISSION_ROWS)[PermissionModule][number]['ops']>;

/** The rows of a module with the plain row type, for code that walks over them. */
export const rowsOf = (module: PermissionModule): readonly PermissionRow[] => PERMISSION_ROWS[module];

export const operationsOf = (module: PermissionModule): string[] => rowsOf(module).flatMap((row) => Object.values(row.ops));

const MODULE_OF = new Map(
  (Object.keys(PERMISSION_ROWS) as PermissionModule[]).flatMap((module) =>
    operationsOf(module).map((operation) => [operation, module] as const),
  ),
);

/** The module an operation belongs to. */
export const moduleOf = (operation: RoleOperation): PermissionModule => MODULE_OF.get(operation)!;

/** Actions the API keeps for certain standard roles, whatever a custom role says. */
export const LIMITED_TO: Partial<Record<RoleOperation, readonly StaffRoleKey[]>> = {
  'orderPayment.authorize': ['MANAGER'],
  'khataReceipt.create': ['MANAGER', 'CASHIER'],
  'khataCorrection.authorize': ['MANAGER'],
  'gstDetails.update': ['MANAGER'],
  'einvoice.update': ['MANAGER'],
};

/** Ticks or clears one box. Doing something needs seeing it: any action ticks its row's View, and clearing View clears the row. */
export function withOperation(granted: ReadonlySet<string>, row: PermissionRow, action: PermissionAction, on: boolean): Set<string> {
  const next = new Set(granted);
  const operation = row.ops[action];
  if (!operation) return next;
  if (on) {
    next.add(operation);
    if (row.ops.view) next.add(row.ops.view);
  } else if (action === 'view') {
    for (const each of Object.values(row.ops)) next.delete(each);
  } else {
    next.delete(operation);
  }
  return next;
}
