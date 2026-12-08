export type OrderStatus = 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUND_PENDING';
export type PaymentMethod = 'RAZORPAY' | 'COD';

export interface Product {
  id: number;
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  category?: string;
  sku?: string;
  barcode?: string;
  unit?: string;
  hsnCode?: string;
  gstRate?: number;
  taxInclusive?: boolean;
  mrp?: number;
  reorderLevel?: number;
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
  cartId?: number;
  token: string;
}

export interface AdminSession {
  email: string;
  role: string;
  token: string;
}

export interface UserRecord {
  id: number;
  name: string;
  email: string;
  role?: string;
}

export interface OrderItem {
  id?: number;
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

export interface PaymentOrderResponse {
  gateway: string;
  razorpayOrderId: string;
  amount: number;
  amountInSubunits?: number;
  currency: string;
  keyId?: string;
}

export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt?: string;
}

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

export interface StoreSettings {
  id: number;
  storeName: string;
  legalName: string;
  gstin?: string;
  stateCode: string;
  address?: string;
  phone?: string;
  email?: string;
  invoicePrefix: string;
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
};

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
