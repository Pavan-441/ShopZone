import type {
  AddressInput,
  CartItem,
  CheckoutPayload,
  ContactMessage,
  Coupon,
  InventoryAlerts,
  InvoiceVerification,
  Order,
  PartyLedgerEntry,
  PaymentOrderResponse,
  Product,
  ProductBatch,
  PurchaseBill,
  PurchaseOrder,
  SavedAddress,
  SchemeRule,
  StockMovement,
  StoreSettings,
  Supplier,
  UserRecord,
} from './models';

const BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080';

export type AuthRoleScope = 'customer' | 'admin' | 'none';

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
  cartId?: number;
  accessToken: string;
  message?: string;
}

export const api = {
  // Auth
  login: (data: { email: string; password: string }) =>
    request<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data: { name: string; email: string; password: string }) =>
    request<LoginResponse>('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  loginAdmin: (data: { email: string; password: string }) =>
    request<LoginResponse>('/auth/admin/login', { method: 'POST', body: JSON.stringify(data) }),

  // Products
  getProducts: () => request<Product[]>('/products'),
  getProduct: (id: number) => request<Product>(`/products/${id}`),
  createProduct: (data: Omit<Product, 'id'>) =>
    request<Product>('/products', { method: 'POST', body: JSON.stringify(data) }, 'admin'),
  updateProduct: (id: number, data: Omit<Product, 'id'>) =>
    request<Product>(`/products/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'admin'),
  deleteProduct: (id: number) =>
    request<{ message?: string }>(`/products/${id}`, { method: 'DELETE' }, 'admin'),

  // Users
  getUsers: () => request<UserRecord[]>('/users', {}, 'admin'),
  updateUser: (id: number, data: { name: string; email: string; password?: string }) =>
    request<{ message: string; user: UserRecord }>(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }, 'customer'),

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
  updateOrderStatus: (orderId: number, status: string) =>
    request<Order>(`/orders/${orderId}/status`, { method: 'PUT', body: JSON.stringify({ status }) }, 'admin'),

  // Payments
  createPaymentOrder: (data: { amount: number; currency: string; userId: number }) =>
    request<PaymentOrderResponse>('/orders/create-payment', { method: 'POST', body: JSON.stringify(data) }, 'customer'),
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
      purchaseRate: number;
      mrp: number;
      sellingPrice: number;
      gstRate?: number;
    }>;
  }) => request<PurchaseBill>('/purchases/bills', { method: 'POST', body: JSON.stringify(data) }, 'admin'),

  // GST, Promos & Settings (M3)
  getStoreSettings: () => request<StoreSettings>('/settings'),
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
};
