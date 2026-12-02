import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DataService } from '../../data-service';
import { AdminOrders } from './admin-orders';
import { Order } from '../../models/order.model';

describe('AdminOrders Component', () => {
  let component: AdminOrders;
  let fixture: ComponentFixture<AdminOrders>;
  let dataService: DataService;

  const mockOrders: Order[] = [
    {
      id: 1,
      userId: 1,
      userName: 'Alice Smith',
      userEmail: 'alice@example.com',
      orderDate: '2026-09-20T10:00:00',
      totalAmount: 150,
      orderStatus: 'PENDING',
      shippingAddress: '123 Main St, Springfield',
      contactPhone: '9876543210',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING'
    },
    {
      id: 2,
      userId: 2,
      userName: 'Bob Johnson',
      userEmail: 'bob@example.com',
      orderDate: '2026-09-21T11:00:00',
      totalAmount: 300,
      orderStatus: 'DELIVERED',
      shippingAddress: '456 Oak St, Metropolis',
      contactPhone: '9123456789',
      paymentMethod: 'RAZORPAY',
      paymentStatus: 'PAID'
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminOrders],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: class {} }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        DataService
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AdminOrders);
    component = fixture.componentInstance;
    dataService = TestBed.inject(DataService);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load all orders and display status counts', () => {
    spyOn(dataService, 'getAllOrders').and.returnValue(of(mockOrders));

    component.loadAllOrders();

    expect(component.orders.length).toBe(2);
    expect(component.filteredOrders.length).toBe(2);
    expect(component.getStatusCount('ALL')).toBe(2);
    expect(component.getStatusCount('PENDING')).toBe(1);
    expect(component.getStatusCount('DELIVERED')).toBe(1);
  });

  it('should filter by status tab', () => {
    component.orders = [...mockOrders];
    component.setStatusFilter('PENDING');

    expect(component.filteredOrders.length).toBe(1);
    expect(component.filteredOrders[0].id).toBe(1);

    component.setStatusFilter('DELIVERED');
    expect(component.filteredOrders.length).toBe(1);
    expect(component.filteredOrders[0].id).toBe(2);

    component.setStatusFilter('ALL');
    expect(component.filteredOrders.length).toBe(2);
  });

  it('should filter by search query (name, email, phone, id)', () => {
    component.orders = [...mockOrders];

    component.searchQuery = 'alice';
    component.onSearchChange();
    expect(component.filteredOrders.length).toBe(1);
    expect(component.filteredOrders[0].userName).toBe('Alice Smith');

    component.searchQuery = '9123456789';
    component.onSearchChange();
    expect(component.filteredOrders.length).toBe(1);
    expect(component.filteredOrders[0].id).toBe(2);

    component.searchQuery = 'nonexistent';
    component.onSearchChange();
    expect(component.filteredOrders.length).toBe(0);
  });

  it('should update order status via dataService', () => {
    component.orders = [
      {
        id: 1,
        userId: 1,
        orderDate: '2026-09-20T10:00:00',
        totalAmount: 150,
        orderStatus: 'PENDING',
        shippingAddress: '123 Main St',
        contactPhone: '9876543210',
        paymentMethod: 'COD',
        paymentStatus: 'PENDING'
      }
    ];
    component.filterOrders();

    const updatedOrder: Order = {
      ...component.orders[0],
      orderStatus: 'SHIPPED'
    };

    spyOn(dataService, 'updateOrderStatus').and.returnValue(of(updatedOrder));

    component.updateOrderStatus(component.orders[0], 'SHIPPED');

    expect(component.orders[0].orderStatus).toBe('SHIPPED');
    expect(component.message).toContain('SHIPPED');
  });
});
