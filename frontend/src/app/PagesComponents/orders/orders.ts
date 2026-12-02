import { Component, OnInit, ChangeDetectorRef, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, DecimalPipe, DatePipe, isPlatformBrowser } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { Navbar } from '../../ReusableComponents/navbar/navbar';
import { Footer } from '../../ReusableComponents/footer/footer';
import { DataService } from '../../data-service';
import { Order, OrderItem, OrderStatus, PaymentStatus } from '../../models/order.model';

@Component({
  standalone: true,
  selector: 'app-orders',
  imports: [
    CommonModule,
    RouterModule,
    Navbar,
    Footer,
    DecimalPipe,
    DatePipe
  ],
  templateUrl: './orders.html',
  styleUrls: ['./orders.css']
})
export class Orders implements OnInit {
  orders: Order[] = [];
  expandedOrderId: number | null = null;
  isLoading: boolean = true;
  userId: number = 0;
  userName: string = '';

  message: string = '';
  messageType: 'success' | 'error' | 'info' | '' = '';

  private platformId = inject(PLATFORM_ID);

  constructor(
    private dataService: DataService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadUserOrders();
    } else {
      this.isLoading = false;
    }
  }

  loadUserOrders(): void {
    if (typeof localStorage === 'undefined') return;

    const storedUserId = localStorage.getItem('userId');
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';

    if (!isLoggedIn || !storedUserId) {
      this.router.navigate(['/login']);
      return;
    }

    this.userId = Number(storedUserId);
    this.userName = localStorage.getItem('userName') || 'Customer';
    this.isLoading = true;
    this.cdr.detectChanges();

    this.dataService.getUserOrders(this.userId).subscribe({
      next: (orders: Order[]) => {
        this.orders = orders || [];
        // Sort newest first
        this.orders.sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime());
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Orders: Error loading user orders:', err);
        this.isLoading = false;
        this.showMessage('Failed to load orders: ' + (err.error?.message || 'Server error'), 'error');
        this.cdr.detectChanges();
      }
    });
  }

  toggleOrderDetails(orderId: number): void {
    if (this.expandedOrderId === orderId) {
      this.expandedOrderId = null;
    } else {
      this.expandedOrderId = orderId;
    }
    this.cdr.detectChanges();
  }

  isExpanded(orderId: number): boolean {
    return this.expandedOrderId === orderId;
  }

  getItemCount(order: Order): number {
    if (!order.orderItems) return 0;
    return order.orderItems.reduce((sum, item) => sum + (item.quantity || 1), 0);
  }

  getItemPrice(item: OrderItem): number {
    return item.productPrice ?? item.price ?? item.product?.price ?? item.products?.price ?? 0;
  }

  getItemName(item: OrderItem): string {
    return item.productName ?? item.product?.name ?? item.products?.name ?? 'Item';
  }

  getItemImage(item: OrderItem): string {
    return item.productImageUrl ?? item.product?.imageUrl ?? item.products?.imageUrl ?? 'assets/placeholder.png';
  }

  getOrderStatusClass(status: OrderStatus | string): string {
    switch (status?.toUpperCase()) {
      case 'DELIVERED': return 'status-delivered';
      case 'SHIPPED': return 'status-shipped';
      case 'PROCESSING': return 'status-processing';
      case 'PENDING': return 'status-pending';
      case 'CANCELLED': return 'status-cancelled';
      default: return 'status-default';
    }
  }

  getPaymentStatusClass(status: PaymentStatus | string): string {
    switch (status?.toUpperCase()) {
      case 'PAID': return 'payment-paid';
      case 'PENDING': return 'payment-pending';
      case 'FAILED': return 'payment-failed';
      default: return 'payment-default';
    }
  }

  showMessage(msg: string, type: 'success' | 'error' | 'info'): void {
    this.message = msg;
    this.messageType = type;
    this.cdr.detectChanges();
  }
}
