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
  cartId?: number;
}

export interface UserRecord {
  id: number;
  name: string;
  email: string;
}

export interface OrderItem {
  id?: number;
  product?: Product;
  productName?: string;
  productPrice?: number;
  productImageUrl?: string;
  quantity: number;
  subtotal?: number;
}

export interface Order {
  id: number;
  user?: UserRecord;
  orderDate: string;
  totalAmount: number;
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
  paymentStatus?: PaymentStatus;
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

export const ORDER_STATUSES: OrderStatus[] = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
