import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DataService } from '../../data-service';
import { Orders } from './orders';
import { Order } from '../../models/order.model';

describe('Orders Component', () => {
  let component: Orders;
  let fixture: ComponentFixture<Orders>;
  let dataService: DataService;

  const mockOrders: Order[] = [
    {
      id: 1,
      userId: 1,
      orderDate: '2026-09-20T10:00:00',
      totalAmount: 150,
      orderStatus: 'DELIVERED',
      shippingAddress: '123 Test Street',
      contactPhone: '9876543210',
      paymentMethod: 'COD',
      paymentStatus: 'PAID',
      orderItems: [
        { id: 1, productName: 'Test Product 1', price: 150, quantity: 1 }
      ]
    },
    {
      id: 2,
      userId: 1,
      orderDate: '2026-09-21T14:30:00',
      totalAmount: 300,
      orderStatus: 'PROCESSING',
      shippingAddress: '123 Test Street',
      contactPhone: '9876543210',
      paymentMethod: 'RAZORPAY',
      paymentStatus: 'PAID',
      orderItems: [
        { id: 2, productName: 'Test Product 2', price: 150, quantity: 2 }
      ]
    }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Orders],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: class {} }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        DataService
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Orders);
    component = fixture.componentInstance;
    dataService = TestBed.inject(DataService);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load orders and sort newest first', () => {
    spyOn(localStorage, 'getItem').and.callFake((key: string) => {
      if (key === 'userId') return '1';
      if (key === 'isLoggedIn') return 'true';
      return null;
    });

    spyOn(dataService, 'getUserOrders').and.returnValue(of(mockOrders));

    component.loadUserOrders();

    expect(component.orders.length).toBe(2);
    expect(component.orders[0].id).toBe(2); // newest first (Sept 21 before Sept 20)
    expect(component.orders[1].id).toBe(1);
  });

  it('should toggle expanded order state', () => {
    expect(component.isExpanded(1)).toBeFalse();
    component.toggleOrderDetails(1);
    expect(component.isExpanded(1)).toBeTrue();
    component.toggleOrderDetails(1);
    expect(component.isExpanded(1)).toBeFalse();
  });

  it('should calculate correct item count and status classes', () => {
    const order = mockOrders[1];
    expect(component.getItemCount(order)).toBe(2);
    expect(component.getOrderStatusClass('DELIVERED')).toBe('status-delivered');
    expect(component.getOrderStatusClass('PROCESSING')).toBe('status-processing');
    expect(component.getPaymentStatusClass('PAID')).toBe('payment-paid');
  });
});
