import { Component, OnInit, ChangeDetectorRef, inject, PLATFORM_ID } from '@angular/core';
import { CommonModule, DecimalPipe, DatePipe, isPlatformBrowser } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../data-service';
import { Order, OrderItem, OrderStatus, PaymentStatus } from '../../models/order.model';

@Component({
  standalone: true,
  selector: 'app-admin-orders',
  imports: [
    CommonModule,
    RouterModule,
    FormsModule,
    DecimalPipe,
    DatePipe
  ],
  templateUrl: './admin-orders.html',
  styleUrls: ['./admin-orders.css']
})
export class AdminOrders implements OnInit {
  orders: Order[] = [];
  filteredOrders: Order[] = [];
  selectedStatus: string = 'ALL';
  searchQuery: string = '';
  isLoading: boolean = true;
  updatingOrderId: number | null = null;
  expandedOrderId: number | null = null;

  statusTabs: string[] = ['ALL', 'PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];
  availableStatuses: OrderStatus[] = ['PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'];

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
      this.loadAllOrders();
    } else {
      this.isLoading = false;
    }
  }

  loadAllOrders(): void {
    this.isLoading = true;
    this.cdr.detectChanges();

    this.dataService.getAllOrders().subscribe({
      next: (orders: Order[]) => {
        this.orders = orders || [];
        // Sort newest first
        this.orders.sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime());
        this.filterOrders();
        this.isLoading = false;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('AdminOrders: Error fetching all orders:', err);
        this.isLoading = false;
        this.showMessage('Failed to load orders: ' + (err.error?.message || 'Server error'), 'error');
        this.cdr.detectChanges();
      }
    });
  }

  filterOrders(): void {
    let result = [...this.orders];

    // Status tab filter
    if (this.selectedStatus !== 'ALL') {
      result = result.filter(o => o.orderStatus?.toUpperCase() === this.selectedStatus);
    }

    // Search query filter
    if (this.searchQuery.trim()) {
      const q = this.searchQuery.trim().toLowerCase();
      result = result.filter(o =>
        (o.id && o.id.toString().includes(q)) ||
        (o.userName && o.userName.toLowerCase().includes(q)) ||
        (o.userEmail && o.userEmail.toLowerCase().includes(q)) ||
        (o.contactPhone && o.contactPhone.toLowerCase().includes(q)) ||
        (o.shippingAddress && o.shippingAddress.toLowerCase().includes(q))
      );
    }

    this.filteredOrders = result;
    this.cdr.detectChanges();
  }

  setStatusFilter(status: string): void {
    this.selectedStatus = status;
    this.filterOrders();
  }

  onSearchChange(): void {
    this.filterOrders();
  }

  getStatusCount(status: string): number {
    if (status === 'ALL') return this.orders.length;
    return this.orders.filter(o => o.orderStatus?.toUpperCase() === status).length;
  }

  updateOrderStatus(order: Order, newStatus: string): void {
    if (!newStatus || newStatus === order.orderStatus) return;

    this.updatingOrderId = order.id;
    this.cdr.detectChanges();

    this.dataService.updateOrderStatus(order.id, newStatus).subscribe({
      next: (updatedOrder: Order) => {
        this.updatingOrderId = null;
        // Update local object
        order.orderStatus = updatedOrder.orderStatus as OrderStatus;
        order.paymentStatus = updatedOrder.paymentStatus as PaymentStatus;
        this.filterOrders();
        this.showMessage(`Order #${order.id} status updated to ${newStatus}.`, 'success');
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error(`AdminOrders: Failed to update order #${order.id}:`, err);
        this.updatingOrderId = null;
        this.showMessage(`Failed to update Order #${order.id}: ` + (err.error?.message || 'Server error'), 'error');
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

  getItemPrice(item: OrderItem): number {
    return item.productPrice ?? item.price ?? item.product?.price ?? item.products?.price ?? 0;
  }

  getItemName(item: OrderItem): string {
    return item.productName ?? item.product?.name ?? item.products?.name ?? 'Item';
  }

  getItemImage(item: OrderItem): string {
    return item.productImageUrl ?? item.product?.imageUrl ?? item.products?.imageUrl ?? 'assets/placeholder.png';
  }

  getItemCount(order: Order): number {
    if (!order.orderItems) return 0;
    return order.orderItems.reduce((sum, item) => sum + (item.quantity || 1), 0);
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

  logoutAdmin(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('isAdminLoggedIn');
      localStorage.removeItem('adminEmail');
    }
    this.router.navigate(['/admin']);
  }

  showMessage(msg: string, type: 'success' | 'error' | 'info'): void {
    this.message = msg;
    this.messageType = type;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.clearMessage();
    }, 4000);
  }

  clearMessage(): void {
    this.message = '';
    this.messageType = '';
    this.cdr.detectChanges();
  }
}
