export type OrderStatus = 'PENDING' | 'PROCESSING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED';
export type PaymentMethod = 'RAZORPAY' | 'STRIPE' | 'COD';

export interface OrderItemProduct {
  id: number;
  name: string;
  description?: string;
  price: number;
  imageUrl?: string;
  category?: string;
}

export interface OrderItem {
  id?: number;
  orderId?: number;
  productId?: number;
  product?: OrderItemProduct;
  products?: OrderItemProduct;
  productName?: string;
  productPrice?: number;
  productImageUrl?: string;
  quantity: number;
  price: number;
  subtotal?: number;
}

export interface Order {
  id: number;
  orderId?: number;
  userId: number;
  userName?: string;
  userEmail?: string;
  orderDate: string;
  totalAmount: number;
  orderStatus: OrderStatus;
  shippingAddress: string;
  contactPhone: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentId?: string;
  razorpayOrderId?: string;
  orderItems?: OrderItem[];
}

export interface PaymentDetails {
  gateway?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
}

export interface CheckoutPayload {
  userId: number;
  shippingAddress: string;
  contactPhone: string;
  paymentMethod: PaymentMethod;
  paymentStatus?: PaymentStatus;
  paymentId?: string;
  paymentDetails?: PaymentDetails;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
}

export interface PaymentOrderResponse {
  gateway: string;
  razorpayOrderId: string;
  amount: number;
  amountInSubunits?: number;
  currency: string;
  keyId?: string;
}

export interface PaymentVerificationPayload {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}

export interface PaymentVerificationResponse {
  verified: boolean;
  status: string;
  message?: string;
}
