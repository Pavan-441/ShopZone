import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CheckoutPayload, Order } from './models/order.model';
import { environment } from '../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class DataService {
  private baseUrl = environment.apiBaseUrl;

  constructor(private http: HttpClient) { }

  getConnection() {
    return this.http.get(this.baseUrl, { responseType: 'text' });
  }

  login(credentials: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/login`, credentials);
  }

  register(userData: any): Observable<string> {
    return this.http.post(`${this.baseUrl}/register`, userData, { responseType: 'text' });
  }

  getUsers(): Observable<any[]> {
    return this.http.get<any[]>(this.baseUrl.concat("/users"));
  }

  getUserById(userId: number) {
    return this.http.get(`${this.baseUrl}/users/${userId}`);
  }

  getProducts(): Observable<any[]> {
    return this.http.get<any[]>(this.baseUrl.concat("/products"));
  }

  addToCart(cartItem: any) {
    return this.http.post(`${this.baseUrl}/cartitems`, cartItem, { responseType: 'text' });
  }

  getCartItems(userId: number): Observable<any[]> {
    return this.http.get<any[]>(`${this.baseUrl}/cartitems/user/${userId}`);
  }

  // made update in this
  updateCartItemQuantity(cartItemId: number, updatedCartItem: any): Observable<string> {
    return this.http.put(`${this.baseUrl}/cartitem/${cartItemId}`, updatedCartItem, {
      responseType: 'text'
    });
  }

  deleteCartItem(cartItemId: number): Observable<string> {
    return this.http.delete(`${this.baseUrl}/cartitem/${cartItemId}`, { responseType: 'text' });
  }

  submitContact(contactData: { name: string; email: string; subject: string; message: string }): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/contact`, contactData);
  }

  private getAuthHeaders(overrideRole?: string, overrideUserId?: number): HttpHeaders {
    let headers = new HttpHeaders();
    if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
      const storedUserId = overrideUserId ?? (localStorage.getItem('userId') ? Number(localStorage.getItem('userId')) : undefined);
      const isAdmin = localStorage.getItem('isAdminLoggedIn') === 'true';
      const effectiveRole = overrideRole ?? (isAdmin ? 'ADMIN' : 'CUSTOMER');
      if (storedUserId !== undefined && !isNaN(storedUserId)) {
        headers = headers.set('X-User-Id', storedUserId.toString());
      }
      if (effectiveRole) {
        headers = headers.set('X-User-Role', effectiveRole);
      }
    } else {
      if (overrideUserId !== undefined) {
        headers = headers.set('X-User-Id', overrideUserId.toString());
      }
      if (overrideRole) {
        headers = headers.set('X-User-Role', overrideRole);
      }
    }
    return headers;
  }

  createOrder(orderData: CheckoutPayload): Observable<Order> {
    const headers = this.getAuthHeaders('CUSTOMER', orderData.userId);
    return this.http.post<Order>(`${this.baseUrl}/orders`, orderData, { headers });
  }

  getUserOrders(userId: number): Observable<Order[]> {
    const headers = this.getAuthHeaders(undefined, userId);
    return this.http.get<Order[]>(`${this.baseUrl}/orders/user/${userId}`, { headers });
  }

  getOrderById(orderId: number): Observable<Order> {
    const headers = this.getAuthHeaders();
    return this.http.get<Order>(`${this.baseUrl}/orders/${orderId}`, { headers });
  }

  getAllOrders(): Observable<Order[]> {
    const headers = this.getAuthHeaders('ADMIN');
    return this.http.get<Order[]>(`${this.baseUrl}/orders`, { headers });
  }

  updateOrderStatus(orderId: number, status: string): Observable<any> {
    const headers = this.getAuthHeaders('ADMIN');
    return this.http.put<any>(`${this.baseUrl}/orders/${orderId}/status`, { status }, { headers });
  }

  createPaymentOrder(paymentData: { amount: number; currency?: string; userId?: number }): Observable<any> {
    const headers = this.getAuthHeaders(undefined, paymentData.userId);
    return this.http.post<any>(`${this.baseUrl}/orders/create-payment`, paymentData, { headers });
  }

  verifyPayment(verifyData: any): Observable<any> {
    return this.http.post<any>(`${this.baseUrl}/orders/verify-payment`, verifyData);
  }
  
}

