import type {
  AddressInput,
  AuditLogEntry,
  BalanceSheetReport,
  CartItem,
  CheckoutPayload,
  ClearanceDeal,
  ContactMessage,
  CopilotResponse,
  Coupon,
  CustomRole,
  ExpiryRescueRunResult,
  GstReport,
  InventoryAlerts,
  InvoiceVerification,
  LedgerBookResponse,
  Order,
  PartyLedgerEntry,
  OrderQuote,
  PaymentOrderResponse,
  PnlReport,
  PosBill,
  PosCustomerProfile,
  PosShift,
  Product,
  ProductBatch,
  PurchaseBill,
  PurchaseOrder,
  ReturnRequest,
  SavedAddress,
  SchemeRule,
  StaffMember,
  StaffRole,
  StockMovement,
  StoreSettings,
  Supplier,
  TenantStore,
  UserRecord,
} from './models';

import { getStorefrontStoreId, storefrontHeaders } from './storefront';

const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080';

/** Sent on `window` when the API no longer accepts a saved sign-in; `detail` is its scope. */
export const SESSION_ENDED_EVENT = 'shopzone:session-ended';

export type AuthRoleScope = 'customer' | 'admin' | 'none';

/**
 * Where a product picture can be loaded from. Uploaded pictures come back as a path on the API (`/products/5/image?v=..`),
 * which has to be pointed at the API's address; pictures saved earlier as full web addresses are left as they are.
 */
export function resolveImageUrl(src: string | null | undefined): string {
  const url = src?.trim() ?? '';
  return url.startsWith('/') ? `${BASE}${url}` : url;
}

function getToken(scope: AuthRoleScope): string | null {
  if (scope === 'customer') return localStorage.getItem('userToken');
  if (scope === 'admin') return localStorage.getItem('adminToken');
  return null;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  scope: AuthRoleScope = 'none',
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const token = getToken(scope);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const adminStoreId = localStorage.getItem('adminStoreId');
  const userStoreId = localStorage.getItem('userStoreId');
  const publicStoreId = localStorage.getItem('publicStoreId');
  // Signed-in requests use the store of the account; everything else (browsing, login, sign-up) uses the store this
  // storefront belongs to. A header the caller set itself (login and sign-up do) is kept.
  const activeStoreId =
    publicStoreId ||
    (scope === 'admin' ? adminStoreId : scope === 'customer' ? userStoreId : adminStoreId || userStoreId) ||
    getStorefrontStoreId();
  if (activeStoreId && !headers.has('x-store-id')) {
    headers.set('x-store-id', activeStoreId);
  }

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (res.status === 204) return undefined as T;

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    // The session has ended (expired, or the password was changed): sign out here too instead of failing on every page.
    if (res.status === 401 && token) window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT, { detail: scope }));
    const msg =
      (typeof data === 'object' && data !== null && 'message' in data
        ? String((data as { message: unknown }).message)
        : typeof data === 'string' && data
          ? data
          : `Request failed (${res.status})`);
    throw new Error(msg);
  }
  return data as T;
}

export interface LoginResponse {
  id: number;
  userId?: number;
  name: string;
  email: string;
  role: string;
  storeId?: number;
  customRoleId?: number | null;
  customRoleName?: string | null;
  customRolePermissions?: Record<string, boolean> | null;
  cartId?: number;
  accessToken: string;
  message?: string;
}

export const api = {
  // Auth
  // A customer signs in to, or joins, the store this storefront belongs to, whatever was signed in here before.
  login: (data: { email: string; password: string }) =>
    request<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify(data), headers: storefrontHeaders() }),
  register: (data: { name: string; email: string; password: string }) =>
    request<LoginResponse>('/auth/register', { method: 'POST', body: JSON.stringify(data), headers: storefrontHeaders() }),
  forgotPassword: (email: string) =>
    request<{ message: string; devOtp?: string }>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
      headers: storefrontHeaders(),
    }),
  resetPassword: (data: { email: string; otp: string; newPassword: string }) =>
    request<{ message: string }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(data),
      headers: storefrontHeaders(),
    }),
  loginAdmin: (data: { email: string; password: string }) =>
    request<LoginResponse>('/auth/admin/login', { method: 'POST', body: JSON.stringify(data) }),
  loginSuperAdmin: (data: { email: string; password: string }) =>
    request<LoginResponse>('/auth/super-admin/login', { method: 'POST', body: JSON.stringify(data) }),
  loginStaff: (data: { email: string; password: string }) =>
    request<LoginResponse>('/auth/staff/login', { method: 'POST', body: JSON.stringify(data) }),
  resolveStoreBySlug: (slug: string) =>
    request<{
      storeId: number;
      slug: string;
      storeName: string;
      tagline?: string | null;
      rentStatus: string;
      featureFlags: StoreSettings['featureFlags'];
      openForOrders: boolean;
    }>(`/settings/resolve/${encodeURIComponent(slug)}`),

  // Products
  // The catalogue is public; a sign-in is sent along because only B2B buyers get wholesale prices. `channel=online` leaves
  // out products the store has hidden from here, also for staff who sign in to the storefront.
  getProducts: () => request<Product[]>('/products?channel=online', {}, 'customer'),
  getProduct: (id: number) => request<Product>(`/products/${id}?channel=online`, {}, 'customer'),
  createProduct: (data: Omit<Product, 'id'>) =>
    request<Product>('/products', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  updateProduct: (id: number, data: Omit<Product, 'id'>) =>
    request<Product>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  deleteProduct: (id: number) =>
    request<{ message?: string }>(`/products/${id}`, { method: 'DELETE' }, 'admin'),

  // Users & Staff
  getUsers: () => request<UserRecord[]>('/users', {}, 'admin'),
  getRoles: () => request<CustomRole[]>('/users/roles', {}, 'admin'),
  createRole: (data: { name: string; description?: string; permissions: Record<string, boolean> }) =>
    request<CustomRole>('/users/roles', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  updateRole: (id: number, data: { name: string; description?: string; permissions: Record<string, boolean> }) =>
    request<CustomRole>(`/users/roles/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  deleteRole: (id: number) =>
    request<{ message: string }>(`/users/roles/${id}`, { method: 'DELETE' }, 'admin'),
  getStaff: () => request<StaffMember[]>('/users/staff', {}, 'admin'),
  createStaff: (data: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    role: StaffRole;
    customRoleId?: number | null;
  }) => request<StaffMember>('/users/staff', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  updateStaffStatus: (id: number, data: { active?: boolean; role?: StaffRole; customRoleId?: number | null }) =>
    request<StaffMember>(`/users/${id}/status`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  updateUser: (id: number, data: { name: string; email: string; password?: string; currentPassword?: string }) =>
    request<{ message: string; user: UserRecord; signInAgain: boolean }>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'customer'),

  // Cart
  getCartItems: (userId: number) => request<CartItem[]>(`/cartitems/user/${userId}`, {}, 'customer'),
  addToCart: (data: { userId: number; productId: number; quantity: number }) =>
    request<{ message: string; item: CartItem }>('/cartitems', { method: 'POST', body: JSON.stringify(data) }, 'customer'),
  updateCartItem: (id: number, quantity: number) =>
    request<{ message: string; item: CartItem }>(`/cartitem/${id}`, { method: 'PUT', body: JSON.stringify({ quantity }) }, 'customer'),
  removeCartItem: (id: number) =>
    request<{ message: string }>(`/cartitem/${id}`, { method: 'DELETE' }, 'customer'),

  // Addresses
  getAddresses: (userId: number) => request<SavedAddress[]>(`/users/${userId}/addresses`, {}, 'customer'),
  createAddress: (userId: number, data: AddressInput) =>
    request<SavedAddress>(`/users/${userId}/addresses`, { method: 'POST', body: JSON.stringify(data) }, 'customer'),
  updateAddress: (id: number, data: AddressInput) =>
    request<SavedAddress>(`/addresses/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'customer'),
  setDefaultAddress: (id: number) =>
    request<SavedAddress>(`/addresses/${id}/default`, { method: 'PUT' }, 'customer'),
  deleteAddress: (id: number) =>
    request<void>(`/addresses/${id}`, { method: 'DELETE' }, 'customer'),

  // Orders
  createOrder: (data: CheckoutPayload) =>
    request<Order>('/orders', { method: 'POST', body: JSON.stringify(data) }, 'customer'),
  getUserOrders: (userId: number) =>
    request<Order[]>(`/orders/user/${userId}`, {}, 'customer'),
  getOrder: (orderId: number) =>
    request<Order>(`/orders/${orderId}`, {}, 'customer'),
  getAllOrders: () =>
    request<Order[]>('/orders', {}, 'admin'),
  cancelOrder: (orderId: number, reason: string) =>
    request<Order>(`/orders/${orderId}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) }, 'customer'),
  // Staff confirm (money seen in the bank) or reject (cancels the order) a UPI order's pending payment.
  reviewUpiPayment: (orderId: number, outcome: 'CONFIRMED' | 'REJECTED', note?: string) =>
    request<Order>(`/orders/${orderId}/payment-review`, { method: 'POST', body: JSON.stringify({ outcome, note }) }, 'admin'),
  updateOrderStatus: (orderId: number, status: string) =>
    request<Order>(`/orders/${orderId}/status`, { method: 'PUT', body: JSON.stringify({ status }) }, 'admin'),

  // What the cart costs right now, priced by the API. The checkout shows this total and pays exactly this.
  quoteOrder: (data: { couponCode?: string; placeOfSupplyStateCode?: string }) =>
    request<OrderQuote>('/orders/quote', { method: 'POST', body: JSON.stringify(data) }, 'customer'),
  // Payments (Razorpay). The API creates the payment session for the cart's own server-side total (there is no
  // amount to send) and verifies the signed result; see PaymentsService in shopzone-api.
  createPaymentOrder: (data: { currency: string; couponCode?: string; placeOfSupplyStateCode?: string }) =>
    request<PaymentOrderResponse>('/orders/create-payment', { method: 'POST', body: JSON.stringify(data) }, 'customer'),
  // Checks the signature Razorpay returned. Placing the order verifies it again, so this is an early "was it declined?" check.
  verifyPayment: (data: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }) =>
    request<{ verified: boolean; status: string }>('/orders/verify-payment', { method: 'POST', body: JSON.stringify(data) }, 'customer'),

  // Contact
  submitContact: (data: { name: string; email: string; subject: string; message: string }) =>
    request<{ message?: string }>('/contact', { method: 'POST', body: JSON.stringify(data) }),
  getContactMessages: () =>
    request<ContactMessage[]>('/contact', {}, 'admin'),

  // Inventory (M1)
  getInventoryBatches: (productId?: number, status?: string) => {
    const q = new URLSearchParams();
    if (productId) q.set('productId', String(productId));
    if (status) q.set('status', status);
    const qs = q.toString();
    return request<ProductBatch[]>(`/inventory/batches${qs ? `?${qs}` : ''}`, {}, 'admin');
  },
  addInventoryBatch: (data: {
    productId: number;
    batchNumber: string;
    mfgDate?: string;
    expiryDate?: string;
    rackLocation?: string;
    purchaseRate: number;
    mrp: number;
    sellingPrice: number;
    quantity: number;
  }) => request<ProductBatch>('/inventory/batches', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  adjustInventoryStock: (data: { batchId: number; qtyDelta: number; notes: string; movementType?: string }) =>
    request<ProductBatch>('/inventory/adjust', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  getInventoryMovements: (productId?: number) =>
    request<StockMovement[]>(`/inventory/movements${productId ? `?productId=${productId}` : ''}`, {}, 'admin'),
  getInventoryAlerts: () =>
    request<InventoryAlerts>('/inventory/alerts', {}, 'admin'),

  // Suppliers & Purchases (M2)
  getSuppliers: () => request<Supplier[]>('/suppliers', {}, 'admin'),
  createSupplier: (data: Omit<Supplier, 'id' | 'currentPayable'>) =>
    request<Supplier>('/suppliers', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  updateSupplier: (id: number, data: Omit<Supplier, 'id' | 'currentPayable'>) =>
    request<Supplier>(`/suppliers/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  getSupplierLedger: (id: number) =>
    request<{ supplier: Supplier; entries: PartyLedgerEntry[] }>(`/suppliers/${id}/ledger`, {}, 'admin'),
  recordSupplierPayment: (id: number, data: { amount: number; paymentMode: string; purchaseBillId?: number; notes?: string }) =>
    request<{ supplier: Supplier; ledgerEntry: PartyLedgerEntry }>(`/suppliers/${id}/payments`, { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  getPurchaseOrders: () => request<PurchaseOrder[]>('/purchases/orders', {}, 'admin'),
  createPurchaseOrder: (data: {
    supplierId: number;
    expectedDate?: string;
    notes?: string;
    items: Array<{ productId: number; orderedQty: number; expectedRate: number }>;
  }) => request<PurchaseOrder>('/purchases/orders', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  updatePurchaseOrderStatus: (id: number, status: 'DRAFT' | 'SENT' | 'CANCELLED') =>
    request<PurchaseOrder>(`/purchases/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }, 'admin'),
  getPurchaseBills: () => request<PurchaseBill[]>('/purchases/bills', {}, 'admin'),
  createPurchaseBill: (data: {
    supplierId: number;
    supplierBillNo: string;
    purchaseOrderId?: number;
    paidAmount?: number;
    items: Array<{
      productId: number;
      batchNumber: string;
      expiryDate?: string;
      qty: number;
      freeQty?: number;
      unitMode?: 'BASE' | 'SECONDARY';
      purchaseRate: number;
      mrp: number;
      sellingPrice: number;
      gstRate?: number;
    }>;
  }) => request<PurchaseBill>('/purchases/bills', { method: 'POST', body: JSON.stringify(data) }, 'admin'),

  // GST, Promos & Settings (M3)
  /** Public: store name, contact details and UPI id only. */
  getStoreSettings: () => request<StoreSettings>('/settings'),
  /** Signed-in staff: also the module switches (and, for an ADMIN, the plan and invoice counter). */
  getManagedSettings: () => request<StoreSettings>('/settings/manage', {}, 'admin'),
  updateStoreSettings: (data: Partial<StoreSettings>) =>
    request<StoreSettings>('/settings', { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  validateCoupon: (data: { code: string; orderAmount: number; channel?: string }) =>
    request<{ valid: boolean; coupon: Coupon; discountAmount: number }>('/coupons/validate', { method: 'POST', body: JSON.stringify(data) }),
  getCoupons: () => request<Coupon[]>('/coupons', {}, 'admin'),
  createCoupon: (data: Omit<Coupon, 'id' | 'usedCount'>) =>
    request<Coupon>('/coupons', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  deleteCoupon: (id: number) => request<{ message: string }>(`/coupons/${id}`, { method: 'DELETE' }, 'admin'),
  getSchemes: () => request<SchemeRule[]>('/schemes', {}, 'admin'),
  createScheme: (data: Omit<SchemeRule, 'id' | 'product'>) =>
    request<SchemeRule>('/schemes', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  deleteScheme: (id: number) => request<{ message: string }>(`/schemes/${id}`, { method: 'DELETE' }, 'admin'),
  verifyInvoice: (hash: string) => request<InvoiceVerification>(`/invoices/verify/${hash}`),

  // POS Terminal & Shifts (M4)
  getCurrentPosShift: () => request<PosShift | null>('/pos/shifts/current', {}, 'admin'),
  openPosShift: (data: { openingCash: number; notes?: string }) =>
    request<PosShift>('/pos/shifts/open', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  closePosShift: (shiftId: number, data: { actualCash: number; notes?: string }) =>
    request<PosShift>(`/pos/shifts/${shiftId}/close`, { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  lookupPosProduct: (code: string) =>
    request<Product[]>(`/pos/lookup?code=${encodeURIComponent(code)}`, {}, 'admin'),
  searchPosCustomers: (q = '') =>
    request<PosCustomerProfile[]>(`/pos/customers?q=${encodeURIComponent(q)}`, {}, 'admin'),
  createPosCustomer: (data: {
    name: string;
    businessName?: string;
    phone: string;
    email?: string;
    gstin?: string;
    address?: string;
    stateCode?: string;
    isWholesale?: boolean;
  }) => request<PosCustomerProfile>('/pos/customers', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  getPosBills: (status?: string, shiftId?: number) => {
    const q = new URLSearchParams();
    if (status) q.set('status', status);
    if (shiftId) q.set('shiftId', String(shiftId));
    const qs = q.toString();
    return request<PosBill[]>(`/pos/bills${qs ? `?${qs}` : ''}`, {}, 'admin');
  },
  getPosBill: (id: number) => request<PosBill>(`/pos/bills/${id}`, {}, 'admin'),
  createPosBill: (data: {
    hold?: boolean;
    customerId?: number;
    customerName?: string;
    customerPhone?: string;
    buyerGstin?: string;
    placeOfSupplyStateCode?: string;
    couponCode?: string;
    notes?: string;
    items: Array<{ productId: number; qty: number; unitPrice?: number; discountAmount?: number; unitMode?: 'BASE' | 'SECONDARY' }>;
    payments?: Array<{ method: string; amount: number; referenceNo?: string }>;
  }) => request<PosBill>('/pos/bills', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  completeHeldPosBill: (
    billId: number,
    data: {
      customerId?: number;
      customerName?: string;
      customerPhone?: string;
      buyerGstin?: string;
      placeOfSupplyStateCode?: string;
      couponCode?: string;
      items: Array<{ productId: number; qty: number; unitPrice?: number; discountAmount?: number; unitMode?: 'BASE' | 'SECONDARY' }>;
      payments: Array<{ method: string; amount: number; referenceNo?: string }>;
    },
  ) => request<PosBill>(`/pos/bills/${billId}/complete`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  updatePosBill: (
    billId: number,
    data: {
      hold?: boolean;
      customerId?: number;
      customerName?: string;
      customerPhone?: string;
      buyerGstin?: string;
      placeOfSupplyStateCode?: string;
      couponCode?: string;
      notes?: string;
      items: Array<{ productId: number; qty: number; unitPrice?: number; discountAmount?: number }>;
      payments?: Array<{ method: string; amount: number; referenceNo?: string }>;
    },
  ) => request<PosBill>(`/pos/bills/${billId}`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  voidPosBill: (billId: number, reason?: string) =>
    request<PosBill>(`/pos/bills/${billId}/void`, { method: 'POST', body: JSON.stringify({ reason }) }, 'admin'),
  exchangePosBill: (
    billId: number,
    data: {
      returnItems: Array<{ productId: number; qty: number }>;
      newItems?: Array<{ productId: number; qty: number; unitPrice?: number; unitMode?: 'BASE' | 'SECONDARY' }>;
      payments?: Array<{ method: string; amount: number; referenceNo?: string }>;
      notes?: string;
    },
  ) =>
    request<{ bill: PosBill; returnCredit: number; newItemsTotal: number; netDifference: number }>(
      `/pos/bills/${billId}/exchange`,
      { method: 'POST', body: JSON.stringify(data) },
      'admin',
    ),

  // Returns / RMA (M5)
  createOrderReturn: (
    orderId: number,
    data: {
      reason: string;
      resolution?: string;
      items: Array<{ productId: number; qty: number; batchId?: number; condition?: string }>;
    },
  ) => request<ReturnRequest>(`/orders/${orderId}/returns`, { method: 'POST', body: JSON.stringify(data) }, 'customer'),
  getMyReturns: () => request<ReturnRequest[]>('/returns/my', {}, 'customer'),
  getAllReturns: (status?: string) =>
    request<ReturnRequest[]>(`/returns${status ? `?status=${encodeURIComponent(status)}` : ''}`, {}, 'admin'),
  reviewReturn: (
    id: number,
    data: {
      status: 'APPROVED' | 'COMPLETED' | 'REJECTED';
      resolution?: string;
      notes?: string;
      items?: Array<{ id?: number; productId?: number; condition: string }>;
    },
  ) => request<ReturnRequest>(`/returns/${id}/review`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),

  // Analytics, Expiry Rescue, Copilot & Reports (M6)
  getClearanceDeals: () => request<ClearanceDeal[]>('/deals/clearance'),
  runExpiryRescue: () =>
    request<ExpiryRescueRunResult>('/analytics/expiry-rescue/run', { method: 'POST' }, 'admin'),
  getCopilot: () => request<CopilotResponse>('/analytics/copilot', {}, 'admin'),
  createDraftPoFromCopilot: (data: {
    supplierId: number;
    notes?: string;
    items: Array<{ productId: number; orderedQty: number; expectedRate: number }>;
  }) => request<PurchaseOrder>('/analytics/copilot/draft-po', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  getPnlReport: () => request<PnlReport>('/analytics/pnl', {}, 'admin'),
  getGstReport: (month?: string) =>
    request<GstReport>(`/analytics/gst${month ? `?month=${encodeURIComponent(month)}` : ''}`, {}, 'admin'),
  getBalanceSheet: () => request<BalanceSheetReport>('/analytics/balance-sheet', {}, 'admin'),
  getLedgerBook: (params?: { from?: string; to?: string; partyType?: string }) => {
    const q = new URLSearchParams();
    if (params?.from) q.set('from', params.from);
    if (params?.to) q.set('to', params.to);
    if (params?.partyType) q.set('partyType', params.partyType);
    const qs = q.toString();
    return request<LedgerBookResponse>(`/analytics/ledger-book${qs ? `?${qs}` : ''}`, {}, 'admin');
  },
  getEinvoiceJson: (source: 'ORDER' | 'POS', id: number) =>
    request<Record<string, unknown>>(`/analytics/einvoice/${source}/${id}`, {}, 'admin'),
  reconcileGstr2a: (data: { month?: string; entries: import('./models').Gstr2aEntry[] }) =>
    request<import('./models').Gstr2aReconcileResponse>(
      '/analytics/gstr2a/reconcile',
      { method: 'POST', body: JSON.stringify(data) },
      'admin',
    ),

  // Wishlist & Audit (M7)
  getWishlist: () => request<Product[]>('/wishlist', {}, 'customer'),
  addToWishlist: (productId: number) =>
    request<{ wishlisted: boolean; productId: number }>(`/wishlist/${productId}`, { method: 'POST' }, 'customer'),
  removeFromWishlist: (productId: number) =>
    request<{ wishlisted: boolean; productId: number }>(`/wishlist/${productId}`, { method: 'DELETE' }, 'customer'),
  getAuditLogs: () => request<AuditLogEntry[]>('/admin/audit', {}, 'admin'),

  // Multi-Tenant SaaS (Super Admin)
  getTenants: () => request<TenantStore[]>('/tenants', {}, 'admin'),
  createTenant: (data: {
    storeName: string;
    legalName?: string;
    ownerName: string;
    adminEmail: string;
    adminPassword: string;
    phone?: string;
    gstin?: string;
    stateCode?: string;
    address?: string;
    subscriptionPlan?: string;
    monthlyRent?: number;
    validDays?: number;
  }) => request<{ store: TenantStore; adminUser: UserRecord }>('/tenants', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  updateTenant: (
    id: number,
    data: {
      storeName?: string;
      legalName?: string;
      ownerName?: string;
      phone?: string;
      gstin?: string;
      stateCode?: string;
      address?: string;
      subscriptionPlan?: string;
      monthlyRent?: number;
      rentStatus?: string;
      featureFlags?: Partial<StoreSettings['featureFlags']>;
    },
  ) =>
    request<TenantStore>(`/tenants/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  getPlanPrices: () => request<{ SILVER: number; GOLD: number; PREMIUM: number }>('/tenants/plans', {}, 'admin'),
  updatePlanPrices: (prices: { SILVER: number; GOLD: number; PREMIUM: number }) =>
    request<{ SILVER: number; GOLD: number; PREMIUM: number }>(
      '/tenants/plan-prices',
      { method: 'PUT', body: JSON.stringify(prices) },
      'admin',
    ),
  renewTenant: (id: number, days = 30) =>
    request<TenantStore>(`/tenants/${id}/renew`, { method: 'POST', body: JSON.stringify({ days }) }, 'admin'),
};
