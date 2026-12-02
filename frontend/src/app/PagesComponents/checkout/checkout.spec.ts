import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DataService } from '../../data-service';
import { Checkout } from './checkout';
import { Order } from '../../models/order.model';

describe('Checkout Component', () => {
  let component: Checkout;
  let fixture: ComponentFixture<Checkout>;
  let dataService: DataService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Checkout],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: class {} }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        DataService
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(Checkout);
    component = fixture.componentInstance;
    dataService = TestBed.inject(DataService);
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should invalidate form when empty', () => {
    component.checkoutForm.controls['fullName'].setValue('');
    component.checkoutForm.controls['contactPhone'].setValue('');
    component.checkoutForm.controls['streetAddress'].setValue('');
    component.checkoutForm.controls['city'].setValue('');
    component.checkoutForm.controls['state'].setValue('');
    component.checkoutForm.controls['pinCode'].setValue('');
    expect(component.checkoutForm.valid).toBeFalse();
  });

  it('should validate 10-digit phone and 6-digit pincode', () => {
    component.checkoutForm.controls['fullName'].setValue('Alice');
    component.checkoutForm.controls['contactPhone'].setValue('123'); // invalid
    component.checkoutForm.controls['streetAddress'].setValue('123 Elm Street');
    component.checkoutForm.controls['city'].setValue('Springfield');
    component.checkoutForm.controls['state'].setValue('IL');
    component.checkoutForm.controls['pinCode'].setValue('1234'); // invalid

    expect(component.checkoutForm.valid).toBeFalse();

    component.checkoutForm.controls['contactPhone'].setValue('9876543210');
    component.checkoutForm.controls['pinCode'].setValue('560001');

    expect(component.checkoutForm.valid).toBeTrue();
  });

  it('should calculate totals and free shipping over 500', () => {
    component.cartItems = [
      { id: 1, quantity: 2, products: { price: 300 } }
    ];
    component.calculateTotals();
    expect(component.subtotal).toBe(600);
    expect(component.shippingFee).toBe(0);
    expect(component.grandTotal).toBe(600);

    component.cartItems = [
      { id: 1, quantity: 1, products: { price: 200 } }
    ];
    component.calculateTotals();
    expect(component.subtotal).toBe(200);
    expect(component.shippingFee).toBe(40);
    expect(component.grandTotal).toBe(240);
  });

  it('should place COD order successfully', () => {
    component.userId = 1;
    component.cartItems = [{ id: 1, quantity: 1, products: { price: 200 } }];
    component.checkoutForm.setValue({
      fullName: 'John Doe',
      contactPhone: '9876543210',
      streetAddress: '123 Main St',
      city: 'Cityville',
      state: 'State',
      pinCode: '123456'
    });
    component.selectedPaymentMethod = 'COD';

    const mockOrder: Order = {
      id: 101,
      userId: 1,
      orderDate: new Date().toISOString(),
      totalAmount: 240,
      orderStatus: 'PENDING',
      shippingAddress: '123 Main St, Cityville, State - 123456 (Recipient: John Doe)',
      contactPhone: '9876543210',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING'
    };

    spyOn(dataService, 'createOrder').and.returnValue(of(mockOrder));

    component.onFormSubmit();

    expect(component.orderPlaced).toBeTrue();
    expect(component.placedOrder?.id).toBe(101);
  });

  it('should initiate online payment order and open modal', () => {
    component.userId = 1;
    component.grandTotal = 500;
    component.cartItems = [{ id: 1, quantity: 1, products: { price: 500 } }];
    component.checkoutForm.setValue({
      fullName: 'Jane Doe',
      contactPhone: '9876543210',
      streetAddress: '456 Oak Avenue',
      city: 'Metropolis',
      state: 'State',
      pinCode: '654321'
    });
    component.selectedPaymentMethod = 'RAZORPAY';

    spyOn(dataService, 'createPaymentOrder').and.returnValue(of({
      gateway: 'RAZORPAY',
      razorpayOrderId: 'order_test_123',
      amount: 500,
      currency: 'INR'
    }));

    component.onFormSubmit();

    expect(component.showPaymentModal).toBeTrue();
    expect(component.paymentOrderSession?.razorpayOrderId).toBe('order_test_123');
  });
});
