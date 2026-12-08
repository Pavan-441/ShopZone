import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { storage } from './storage';
import {
  AddressInput,
  CartItem,
  CheckoutPayload,
  ContactMessage,
  Order,
  PaymentOrderResponse,
  Product,
  SavedAddress,
  UserRecord
} from './models';

export interface LoginResponse {
  userId?: number;
  id?: number;
  name?: string;
  email?: string;
  cartId?: number;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private base = environment.apiBaseUrl;

  // The backend trusts these headers for order isolation; see docs/pending-tasks.md SEC-01..03.
  // Admin and customer sessions can be open side by side (e.g. in two tabs), so each call names its role.
  private identity(role: 'ADMIN' | 'CUSTOMER' = 'CUSTOMER', userId?: number): HttpHeaders {
    let headers = new HttpHeaders();
    const id = userId ?? Number(storage.get('userId'));
    if (role === 'CUSTOMER' && id && !isNaN(id)) headers = headers.set('X-User-Id', String(id));
    return headers.set('X-User-Role', role);
  }

  // Auth
  login(credentials: { email: string; password: string }): Observable<LoginResponse> {
    return this.http.post<LoginResponse>(`${this.base}/login`, credentials);
  }

  register(data: { name: string; email: string; password: string }): Observable<string> {
    return this.http.post(`${this.base}/register`, data, { responseType: 'text' });
  }

  adminLogin(credentials: { email: string; password: string }): Observable<{ message?: string }> {
    return this.http.post<{ message?: string }>(`${this.base}/admin`, credentials);
  }

  // Users
  getUsers(): Observable<UserRecord[]> {
    return this.http.get<UserRecord[]>(`${this.base}/users`);
  }

  updateUser(id: number, data: { name: string; email: string; password?: string }): Observable<string> {
    return this.http.put(`${this.base}/users/${id}`, data, { responseType: 'text' });
  }

  // Products
  getProducts(): Observable<Product[]> {
    return this.http.get<Product[]>(`${this.base}/products`);
  }

  getProduct(id: number): Observable<Product> {
    return this.http.get<Product>(`${this.base}/products/${id}`);
  }

  createProduct(p: Omit<Product, 'id'>): Observable<string> {
    return this.http.post(`${this.base}/products`, p, { responseType: 'text' });
  }

  updateProduct(p: Product): Observable<string> {
    return this.http.put(`${this.base}/products/${p.id}`, p, { responseType: 'text' });
  }

  deleteProduct(id: number): Observable<string> {
    return this.http.delete(`${this.base}/products/${id}`, { responseType: 'text' });
  }

  // Cart
  getCartItems(userId: number): Observable<CartItem[]> {
    return this.http.get<CartItem[]>(`${this.base}/cartitems/user/${userId}`);
  }

  addToCart(item: { userId: number; productId: number; quantity: number }): Observable<string> {
    return this.http.post(`${this.base}/cartitems`, item, { responseType: 'text' });
  }

  updateCartItem(cartItemId: number, quantity: number): Observable<string> {
    return this.http.put(`${this.base}/cartitem/${cartItemId}`, { quantity }, { responseType: 'text' });
  }

  deleteCartItem(cartItemId: number): Observable<string> {
    return this.http.delete(`${this.base}/cartitem/${cartItemId}`, { responseType: 'text' });
  }

  // Orders
  createOrder(payload: CheckoutPayload): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders`, payload, {
      headers: this.identity('CUSTOMER', payload.userId)
    });
  }

  getUserOrders(userId: number): Observable<Order[]> {
    return this.http.get<Order[]>(`${this.base}/orders/user/${userId}`, { headers: this.identity('CUSTOMER', userId) });
  }

  getOrder(orderId: number): Observable<Order> {
    return this.http.get<Order>(`${this.base}/orders/${orderId}`, { headers: this.identity('CUSTOMER') });
  }

  getAllOrders(): Observable<Order[]> {
    return this.http.get<Order[]>(`${this.base}/orders`, { headers: this.identity('ADMIN') });
  }

  cancelOrder(orderId: number, reason: string): Observable<Order> {
    return this.http.post<Order>(`${this.base}/orders/${orderId}/cancel`, { reason }, { headers: this.identity('CUSTOMER') });
  }

  updateOrderStatus(orderId: number, status: string): Observable<Order> {
    return this.http.put<Order>(`${this.base}/orders/${orderId}/status`, { status }, { headers: this.identity('ADMIN') });
  }

  // Payments
  createPaymentOrder(data: { amount: number; currency: string; userId: number }): Observable<PaymentOrderResponse> {
    return this.http.post<PaymentOrderResponse>(`${this.base}/orders/create-payment`, data, {
      headers: this.identity('CUSTOMER', data.userId)
    });
  }

  verifyPayment(data: { razorpayOrderId: string; razorpayPaymentId: string; razorpaySignature: string }): Observable<{ verified: boolean; status: string }> {
    return this.http.post<{ verified: boolean; status: string }>(`${this.base}/orders/verify-payment`, data);
  }

  // Addresses
  getAddresses(userId: number): Observable<SavedAddress[]> {
    return this.http.get<SavedAddress[]>(`${this.base}/users/${userId}/addresses`, { headers: this.identity('CUSTOMER', userId) });
  }

  createAddress(userId: number, address: AddressInput): Observable<SavedAddress> {
    return this.http.post<SavedAddress>(`${this.base}/users/${userId}/addresses`, address, { headers: this.identity('CUSTOMER', userId) });
  }

  updateAddress(id: number, address: AddressInput): Observable<SavedAddress> {
    return this.http.put<SavedAddress>(`${this.base}/addresses/${id}`, address, { headers: this.identity('CUSTOMER') });
  }

  setDefaultAddress(id: number): Observable<SavedAddress> {
    return this.http.put<SavedAddress>(`${this.base}/addresses/${id}/default`, {}, { headers: this.identity('CUSTOMER') });
  }

  deleteAddress(id: number): Observable<void> {
    return this.http.delete<void>(`${this.base}/addresses/${id}`, { headers: this.identity('CUSTOMER') });
  }

  // Contact
  submitContact(data: { name: string; email: string; subject: string; message: string }): Observable<{ message?: string }> {
    return this.http.post<{ message?: string }>(`${this.base}/contact`, data);
  }

  getContactMessages(): Observable<ContactMessage[]> {
    return this.http.get<ContactMessage[]>(`${this.base}/contact`);
  }
}
