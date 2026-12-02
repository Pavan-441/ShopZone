import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DataService } from '../../data-service';

import { Cart } from './cart';

describe('Cart', () => {
  let component: Cart;
  let fixture: ComponentFixture<Cart>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Cart],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: class {} }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        DataService
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(Cart);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should calculate total price correctly', () => {
    component.cartItems = [
      { id: 1, products: { price: 50 }, quantity: 2 },
      { id: 2, products: { price: 100 }, quantity: 1 }
    ];
    component.calculateTotalPrice();
    expect(component.totalPrice).toBe(200);
  });

  it('should load cart items when user is logged in', () => {
    const dataService = TestBed.inject(DataService);
    spyOn(localStorage, 'getItem').and.callFake((key: string) => {
      if (key === 'userId') return '1';
      if (key === 'isLoggedIn') return 'true';
      return null;
    });

    const mockCartItems = [
      { id: 10, products: { id: 1, name: 'Item 1', price: 40 }, quantity: 2 }
    ];
    spyOn(dataService, 'getCartItems').and.returnValue(of(mockCartItems));

    component.loadCartItems();

    expect(component.cartItems.length).toBe(1);
    expect(component.totalPrice).toBe(80);
  });

  it('should navigate to /checkout when checkout is clicked with items', () => {
    const router = TestBed.inject(provideRouter([{ path: '**', component: class {} }]) ? require('@angular/router').Router : null);
    const navigateSpy = spyOn(component['router'], 'navigate');
    component.cartItems = [{ id: 1, quantity: 1, products: { price: 100 } }];
    component.checkout();
    expect(navigateSpy).toHaveBeenCalledWith(['/checkout']);
  });

  it('should not navigate to /checkout when cart is empty', () => {
    const navigateSpy = spyOn(component['router'], 'navigate');
    component.cartItems = [];
    component.checkout();
    expect(navigateSpy).not.toHaveBeenCalled();
    expect(component.message).toContain('empty');
  });
});
