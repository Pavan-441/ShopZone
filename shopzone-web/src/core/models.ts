export type OrderStatus = 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUND_PENDING' | 'REFUND_CHECK';
export type PaymentMethod = 'RAZORPAY' | 'COD' | 'KHATA' | 'UPI';

export interface Product {
  id: number;
  name: string;
  description?: string;
  price: number;
  wholesalePrice?: number | null;
  minB2bQty?: number;
  imageUrl?: string;
  category?: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  secondaryUnit?: string | null;
  conversionFactor?: number;
  hsnCode?: string;
  gstRate?: number;
  taxInclusive?: boolean;
  /** Null when the product has none: a cash sale then pays the selling price. */
  mrp?: number | null;
  reorderLevel?: number;
  /** False once the shop switched it off: kept, but in no list to sell or order from. */
  enabled?: boolean;
  /** Shown and sold in the online storefront. Off means the counter only. */
  showOnline?: boolean;
  availableStock?: number;
}

export interface ProductBatch {
  id: number;
  productId: number;
  batchNumber: string;
  mfgDate?: string;
  expiryDate?: string;
  rackLocation?: string;
  purchaseRate: number;
  mrp: number;
  sellingPrice: number;
  initialQty: number;
  availableQty: number;
  status: string;
  product?: { id: number; name: string; sku?: string; unit?: string };
}

export interface StockMovement {
  id: number;
  productId: number;
  batchId?: number;
  movementType: string;
  qtyDelta: number;
  balanceAfter: number;
  referenceType?: string;
  referenceId?: number;
  notes?: string;
  createdAt: string;
  product?: { id: number; name: string; sku?: string };
  batch?: { id: number; batchNumber: string };
}

export interface InventoryAlerts {
  lowStock: Array<{ id: number; name: string; sku?: string; reorderLevel: number; availableStock: number }>;
  expiringSoon: ProductBatch[];
}

export interface Supplier {
  id: number;
  name: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  gstin?: string;
  stateCode: string;
  address?: string;
  paymentTermsDays: number;
  currentPayable: number;
}

export interface PartyLedgerEntry {
  id: number;
  partyType: 'CUSTOMER' | 'SUPPLIER';
  partyId: number;
  entryType: 'DEBIT' | 'CREDIT';
  amount: number;
  balanceAfter: number;
  paymentMode?: string;
  referenceType?: string;
  notes?: string;
  createdAt: string;
}

export interface PurchaseOrder {
  id: number;
  poNumber: string;
  supplierId: number;
  status: string;
  expectedDate?: string;
  notes?: string;
  totalEstimated: number;
  createdAt: string;
  supplier?: { id: number; name: string; phone: string };
  items: Array<{
    id: number;
    productId: number;
    orderedQty: number;
    receivedQty: number;
    expectedRate: number;
    product?: { id: number; name: string; sku?: string; unit?: string };
  }>;
}

export interface PurchaseBill {
  id: number;
  billNumber: string;
  supplierBillNo: string;
  supplierId: number;
  purchaseOrderId?: number;
  billDate: string;
  subtotal: number;
  cgstAmount: number;
  sgstAmount: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: string;
  supplier?: { id: number; name: string; gstin?: string };
  purchaseOrder?: { id: number; poNumber: string };
  items: Array<{
    id: number;
    productId: number;
    batchNumber: string;
    qty: number;
    freeQty: number;
    purchaseRate: number;
    lineTotal: number;
    product?: { id: number; name: string; sku?: string };
  }>;
}

export interface CartItem {
  id: number;
  quantity: number;
  products: Product;
}

export interface SessionUser {
  id: number;
  name: string;
  email: string;
  role: string;
  storeId?: number;
  cartId?: number;
  token: string;
}

export interface AdminSession {
  email: string;
  name?: string;
  role: string;
  storeId?: number;
  portal?: 'super-admin' | 'admin' | 'pos';
  customRoleId?: number | null;
  customRoleName?: string | null;
  customRolePermissions?: CustomRolePermissions | null;
  token: string;
}

export interface UserRecord {
  id: number;
  name: string;
  email: string;
  role?: string;
  storeId?: number;
}

export type StaffRole = 'CASHIER' | 'WAREHOUSE' | 'MANAGER' | 'ADMIN';

/** The modules a custom role opens and what it may do there (ids from `roleOperations.ts`). */
export type CustomRolePermissions = Partial<StaffModuleFlags> & {
  /** Missing only in a session that began before permissions had operations; the API decides then. */
  operations?: string[];
};

export interface CustomRole {
  id: number;
  storeId: number;
  name: string;
  description?: string | null;
  /** Switched off: its people can open nothing until it is on again. */
  active: boolean;
  permissions: CustomRolePermissions;
  userCount: number;
  createdAt?: string;
}

export interface StaffMember {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  role: StaffRole;
  active: boolean;
  hasPasscode?: boolean;
  customRoleId?: number | null;
  customRole?: { id: number; name: string; permissionsJson?: string } | null;
}

export interface OrderItem {
  id?: number;
  productId?: number;
  product?: Product;
  productName?: string;
  productPrice?: number;
  productImageUrl?: string;
  hsnCode?: string;
  gstRate?: number;
  taxableAmount?: number;
  taxAmount?: number;
  discountAmount?: number;
  quantity: number;
  subtotal?: number;
}

export interface OwnerOverview {
  days: number;
  periodSummary: {
    posRevenue: number;
    posBills: number;
    onlineRevenue: number;
    onlineOrders: number;
    totalRevenue: number;
  };
  openShifts: Array<{
    id: number;
    cashierName: string;
    cashierRole: string;
    openedAt: string;
    openingCash: number;
    billCount: number;
    cashSales: number;
    upiSales: number;
    cardSales: number;
    totalSales: number;
  }>;
  recentClosedShifts: Array<{
    id: number;
    cashierName: string;
    closedAt: string;
    expectedCash: number;
    actualCash: number;
    variance: number;
  }>;
  voidedBills: Array<{
    id: number;
    billNumber: string;
    totalAmount: number;
    notes?: string | null;
    createdAt: string;
  }>;
  recentLogins: Array<{
    id: number;
    action: string;
    email?: string | null;
    createdAt: string;
  }>;
  subscription: {
    plan: string;
    monthlyRent: number;
    planExpiresAt?: string | null;
    rentStatus: string;
  } | null;
}

export interface Order {
  id: number;
  orderNumber?: string;
  user?: UserRecord;
  orderDate: string;
  subtotalAmount?: number;
  discountAmount?: number;
  couponCode?: string;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  roundOff?: number;
  totalAmount: number;
  buyerGstin?: string;
  placeOfSupplyStateCode?: string;
  verificationHash?: string;
  orderStatus: OrderStatus;
  shippingAddress: string;
  contactPhone: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string;
  razorpayOrderId?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  orderItems?: OrderItem[];
}

export interface CheckoutPayload {
  userId: number;
  shippingAddress: string;
  contactPhone: string;
  paymentMethod: PaymentMethod;
  couponCode?: string;
  buyerGstin?: string;
  placeOfSupplyStateCode?: string;
  paymentId?: string;
  /** For `paymentMethod: 'UPI'`: the reference (UTR) from the customer's UPI app after paying. */
  upiReference?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  paymentDetails?: {
    gateway?: string;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    razorpaySignature?: string;
  };
}

/**
 * What an order for the cart would cost right now, priced by the API (wholesale price breaks, coupon, GST and
 * whole-rupee rounding). `totalAmount` is the only figure the checkout may show as "payable" or pay.
 */
export interface OrderQuote {
  subtotalAmount: number;
  discountAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  roundOff: number;
  totalAmount: number;
  couponCode: string | null;
  channel: 'B2B' | 'B2C';
}

/**
 * A payment session from the API. `amount` is in paise. `mode` decides the checkout: `sandbox` shows the
 * built-in "Simulate payment" dialog, `live` opens Razorpay's real checkout using `keyId`.
 */
export interface PaymentOrderResponse {
  gateway: string;
  mode?: 'sandbox' | 'live';
  razorpayOrderId: string;
  amount: number;
  amountInSubunits?: number;
  currency: string;
  keyId?: string;
}

export type RenewalStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED';

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt?: string;
  /** Set only when the message is a store owner's renewal request. */
  requestStatus?: RenewalStatus | null;
  requestStoreId?: number | null;
  requestDays?: number | null;
  paymentRef?: string | null;
  decisionNote?: string | null;
  decidedAt?: string | null;
}

/** A store's newest renewal request, as its owner sees it. */
export type RenewalRequest = Pick<
  ContactMessage,
  'requestStatus' | 'requestDays' | 'paymentRef' | 'decisionNote' | 'decidedAt' | 'createdAt'
>;

export interface AddressFields {
  fullName: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  pinCode: string;
}

export interface AddressInput extends AddressFields {
  makeDefault?: boolean;
}

export interface SavedAddress extends AddressFields {
  id: number;
  defaultAddress: boolean;
}

export interface FeatureFlags {
  pos: boolean;
  onlineStore: boolean;
  b2bMode: boolean;
  khata: boolean;
  purchases: boolean;
  returns: boolean;
  promos: boolean;
  analytics: boolean;
}

export type StaffRoleKey = 'MANAGER' | 'CASHIER' | 'WAREHOUSE';

export interface StaffModuleFlags extends FeatureFlags {
  products: boolean;
  inventory: boolean;
}

export type RolePermissions = Record<StaffRoleKey, StaffModuleFlags>;

export interface StoreSettings {
  id: number;
  /** The store's saved web address: its online shop is at `/s/<slug>`. */
  slug?: string | null;
  /** False when the store has no online shop (its "Online Storefront" module is off). */
  onlineStore?: boolean;
  storeName: string;
  legalName: string;
  gstin?: string;
  stateCode: string;
  address?: string;
  phone?: string;
  email?: string;
  /** Staff only: the public `GET /settings` leaves these out. */
  invoicePrefix?: string;
  posPrefix?: string;
  tagline?: string;
  footerNote?: string;
  upiId?: string;
  subscriptionPlan?: 'SILVER' | 'GOLD' | 'PREMIUM' | string;
  featureFlags?: FeatureFlags;
  rolePermissions?: RolePermissions;
  ownerName?: string;
  monthlyRent?: number;
  planExpiresAt?: string;
  rentStatus?: 'ACTIVE' | 'EXPIRED' | 'SUSPENDED' | string;
  locationName?: string;
  locationEmail?: string;
  locationAddress?: string;
}

export interface TenantStore extends StoreSettings {
  stats?: { userCount: number; productCount: number; billCount: number };
  /** The location email's own mailbox is saved, so store emails come from that address. */
  mailboxConfigured?: boolean;
  smtpHost?: string | null;
  smtpPort?: number | null;
}

export interface Coupon {
  id: number;
  code: string;
  type: 'PERCENT' | 'FLAT';
  value: number;
  minOrderAmount: number;
  maxDiscount?: number;
  usageLimit?: number;
  usedCount: number;
  channel: string;
  active: boolean;
}

export interface SchemeRule {
  id: number;
  name: string;
  productId?: number;
  category?: string;
  ruleType: 'QTY_SLAB_DISCOUNT' | 'BUY_X_GET_Y';
  minQty: number;
  freeQty: number;
  discountPct: number;
  channel: string;
  active: boolean;
  product?: { id: number; name: string; sku?: string };
}

export interface InvoiceVerification {
  verified: boolean;
  orderNumber: string;
  orderDate: string;
  orderStatus: string;
  paymentStatus: string;
  subtotalAmount?: number;
  discountAmount?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  roundOff?: number;
  totalAmount: number;
  storeName: string;
  storeGstin?: string;
  itemCount: number;
}

export interface PosShift {
  id: number;
  cashierId: number;
  openedAt: string;
  closedAt?: string;
  openingCash: number;
  expectedCash?: number;
  actualCash?: number;
  variance?: number;
  status: 'OPEN' | 'CLOSED';
  notes?: string;
  cashier?: { id: number; name: string; email: string };
  _count?: { bills: number };
}

export interface PosBillItem {
  id: number;
  posBillId: number;
  productId: number;
  batchId?: number;
  productName: string;
  hsnCode?: string;
  qty: number;
  mrp?: number;
  unitPrice: number;
  discountAmount: number;
  /** The cashier's own part of `discountAmount` (without schemes and coupon). */
  manualDiscount?: number | null;
  gstRate: number;
  taxableAmount: number;
  taxAmount: number;
  lineTotal: number;
  unitCost: number;
}

export interface PosPayment {
  id: number;
  posBillId: number;
  method: 'CASH' | 'UPI' | 'CARD' | 'KHATA_CREDIT' | 'LOYALTY';
  amount: number;
  /** Cash the customer handed over; the change was this less `amount`. */
  tenderedAmount?: number | null;
  referenceNo?: string;
  paidAt: string;
}

export interface PosBill {
  id: number;
  billNumber: string;
  shiftId: number;
  customerId?: number;
  customerName?: string;
  customerPhone?: string;
  buyerGstin?: string;
  status: 'HELD' | 'COMPLETED' | 'VOIDED' | 'RETURNED';
  subtotal: number;
  discountAmount: number;
  couponCode?: string;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  roundOff: number;
  totalAmount: number;
  paidAmount?: number;
  dueAmount?: number;
  totalCost: number;
  verificationHash?: string;
  notes?: string;
  createdAt: string;
  items: PosBillItem[];
  payments: PosPayment[];
  shift?: PosShift;
}

export interface PosQuote {
  lines: Array<{ productId: number; offerDiscount: number; offerLabel: string | null }>;
  couponCode: string | null;
  couponDiscount: number;
  totalAmount: number;
}

export interface PosCustomerProfile {
  id: number;
  name: string;
  businessName?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  address?: string | null;
  stateCode?: string | null;
  role: string;
  currentBalance: number;
}

/** One page of a store's customers. */
export interface PosCustomerPage {
  customers: PosCustomerProfile[];
  /** Every customer that matches, on all pages together. */
  total: number;
  page: number;
  pageSize: number;
}

export const ORDER_STATUSES: OrderStatus[] = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

export const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Order placed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const PAYMENT_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  PAID: 'Paid',
  FAILED: 'Failed',
  REFUND_PENDING: 'Refund pending',
  REFUND_CHECK: 'Check for refund',
  KHATA: 'ShopZone Khata',
};

export const PAYMENT_METHOD_LABEL: Record<string, string> = {
  COD: 'Cash on delivery',
  UPI: 'UPI',
  KHATA: 'ShopZone Khata',
  RAZORPAY: 'Online (Razorpay)',
};

export function paymentMethodLabel(method: string): string {
  return PAYMENT_METHOD_LABEL[method] ?? method;
}

/**
 * The payment status as people should read it. A UPI payment stays "Pending" until staff confirm the money
 * arrived, which is clearer as "Awaiting verification"; an unpaid cancelled order was never collected.
 */
export function paymentStatusLabel(o: Pick<Order, 'paymentMethod' | 'paymentStatus' | 'orderStatus'>): string {
  const cancelled = o.orderStatus === 'CANCELLED';
  if (o.paymentStatus === 'PENDING') {
    if (o.paymentMethod === 'UPI') return cancelled ? 'Not confirmed' : 'Awaiting verification';
    if (cancelled) return 'Not collected';
  }
  return PAYMENT_LABEL[o.paymentStatus] || o.paymentStatus;
}

export function statusTone(status: string): string {
  switch (status) {
    case 'DELIVERED':
    case 'PAID':
      return 'success';
    case 'SHIPPED':
    case 'PROCESSING':
      return 'info';
    case 'CANCELLED':
    case 'FAILED':
      return 'danger';
    case 'REFUND_PENDING':
    case 'REFUND_CHECK':
    case 'PENDING':
    default:
      return 'warning';
  }
}

export function canCancelOrder(o: Order): boolean {
  return o.orderStatus === 'PENDING' || o.orderStatus === 'PROCESSING';
}

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount || 0);
}

export function formatAddress(a: AddressFields): string {
  return `${a.street}, ${a.city}, ${a.state} – ${a.pinCode}`;
}

export function splitAddress(raw: string): { text: string; recipient?: string } {
  const m = raw?.match(/^(.*)\s+\(Recipient:\s*(.+)\)$/);
  return m ? { text: m[1], recipient: m[2] } : { text: raw };
}

export function categoryIcon(cat: string): string {
  const c = cat.toLowerCase();
  if (c.includes('drink')) return 'fa-mug-hot';
  if (c.includes('diar') || c.includes('dairy')) return 'fa-cheese';
  if (c.includes('choc')) return 'fa-candy-cane';
  if (c.includes('snack')) return 'fa-cookie-bite';
  if (c.includes('soap') || c.includes('care')) return 'fa-pump-soap';
  if (c.includes('station')) return 'fa-pen-ruler';
  return 'fa-tag';
}

export function orderItemName(i: OrderItem): string {
  return i.productName || i.product?.name || 'Product';
}

export function orderItemPrice(i: OrderItem): number {
  return i.productPrice ?? i.product?.price ?? 0;
}

export function orderItemImage(i: OrderItem): string | undefined {
  return i.productImageUrl || i.product?.imageUrl;
}

export function itemCount(items: { quantity: number }[]): number {
  return items.reduce((s, i) => s + (i.quantity || 0), 0);
}

export function errorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  return fallback;
}

export type ReturnStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'COMPLETED';
export type ReturnResolution = 'REFUND_ORIGINAL' | 'REFUND_KHATA' | 'REPLACEMENT';
export type ReturnCondition = 'SEALED_RESELLABLE' | 'DAMAGED' | 'EXPIRED';

export interface ReturnItem {
  id: number;
  returnRequestId: number;
  productId: number;
  batchId?: number;
  qty: number;
  condition: ReturnCondition | string;
  refundLineAmount: number;
  product?: { id: number; name: string; sku?: string; imageUrl?: string };
  batch?: { id: number; batchNumber: string };
}

export interface ReturnRequest {
  id: number;
  returnNumber: string;
  orderId?: number;
  posBillId?: number;
  userId: number;
  status: ReturnStatus | string;
  reason: string;
  resolution: ReturnResolution | string;
  refundAmount: number;
  creditNoteNo?: string;
  reviewedBy?: number;
  createdAt: string;
  resolvedAt?: string;
  order?: { id: number; orderNumber?: string };
  posBill?: { id: number; billNumber: string };
  user?: { id: number; name: string; email?: string };
  items: ReturnItem[];
}

export interface CustomerKhataSummary {
  id: number;
  name: string;
  email?: string;
  role: string;
  currentBalance: number;
}

export interface ClearanceDeal {
  batchId: number;
  productId: number;
  name: string;
  imageUrl?: string | null;
  category?: string | null;
  originalPrice: number;
  clearanceDiscountPct: number;
  clearancePrice: number;
  availableQty: number;
  expiryDate?: string | null;
  batchNumber: string;
}

export interface ExpiryRescueRunResult {
  expiredCount: number;
  clearanceTaggedCount: number;
  rules: Array<{ daysLeft: number; discountPct: number }>;
}

export interface CopilotItem {
  productId: number;
  name: string;
  sku?: string | null;
  category?: string | null;
  availableStock: number;
  reorderLevel: number;
  packSize: number;
  sold30d: number;
  avgDailySales: number;
  daysLeft: number;
  suggestedOrderQty: number;
  expectedRate: number;
}

export interface CopilotSupplierGroup {
  supplierId: number | null;
  supplierName: string;
  items: CopilotItem[];
}

export interface CopilotResponse {
  generatedAt: string;
  totalFlagged: number;
  suppliers: CopilotSupplierGroup[];
}

export interface PnlCategoryRow {
  category: string;
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number;
}

export interface PnlReport {
  onlineRevenue: number;
  onlineCost: number;
  posRevenue: number;
  posCost: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  grossMarginPct: number;
  expiringSoonValue: number;
  lowStockCount: number;
  byCategory: PnlCategoryRow[];
}

export interface GstReportRow {
  id?: number;
  source: 'ONLINE' | 'POS' | 'CREDIT_NOTE';
  invoiceNumber: string;
  date: string;
  buyerGstin?: string | null;
  placeOfSupply: string;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalTax: number;
  totalAmount: number;
  irn?: string | null;
  ackNo?: string | null;
  ewayBillNo?: string | null;
}

export interface GstReport {
  month: string;
  orderCount: number;
  posBillCount: number;
  totalTaxable: number;
  totalCgst: number;
  totalSgst: number;
  totalIgst: number;
  totalTax: number;
  totalAmount: number;
  rows: GstRowOrAlias[];
}

type GstRowOrAlias = GstReportRow;

export interface AuditLogEntry {
  id: number;
  actorId?: number | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  beforeJson?: string | null;
  afterJson?: string | null;
  createdAt: string;
}

export interface BalanceSheetReport {
  asOf: string;
  assets: {
    cashAndBank: number;
    inventoryValuation: number;
    customerReceivables: number;
    totalAssets: number;
  };
  liabilities: {
    supplierPayables: number;
    customerAdvances: number;
    totalLiabilities: number;
  };
  equity: {
    netEquity: number;
    grossProfit: number;
    grossMarginPct: number;
  };
}

export interface LedgerBookEntry {
  id: string;
  date: string;
  source: string;
  voucherNo: string;
  partyName: string;
  entryType: string;
  paymentMode: string;
  amount: number;
  notes: string;
}

export interface LedgerBookResponse {
  totalEntries: number;
  totalCredits: number;
  totalDebits: number;
  netFlow: number;
  entries: LedgerBookEntry[];
}

export interface EwayIrnResponse {
  source: 'ORDER' | 'POS';
  id: number;
  invoiceNumber: string;
  totalAmount: number;
  ewayBillRequired: boolean;
  irn: string | null;
  ackNo: string | null;
  ewayBillNo: string | null;
  vehicleNo: string | null;
  transportDistanceKm: number | null;
}

export interface Gstr2aEntry {
  supplierGstin: string;
  supplierBillNo: string;
  billDate?: string;
  taxableAmount: number;
  taxAmount: number;
  totalAmount: number;
}

export interface Gstr2aReconcileRow {
  status: 'MATCHED' | 'MISMATCHED' | 'MISSING_IN_BOOKS' | 'MISSING_IN_PORTAL';
  supplierGstin: string;
  supplierName: string | null;
  supplierBillNo: string;
  billDate: string | null;
  booksTaxable: number | null;
  booksTax: number | null;
  booksTotal: number | null;
  portalTaxable: number | null;
  portalTax: number | null;
  portalTotal: number | null;
  taxDiff: number;
  totalDiff: number;
}

export interface Gstr2aReconcileResponse {
  month: string | null;
  summary: {
    matched: number;
    mismatched: number;
    missingInBooks: number;
    missingInPortal: number;
    eligibleItc: number;
    atRiskItc: number;
  };
  rows: Gstr2aReconcileRow[];
}
