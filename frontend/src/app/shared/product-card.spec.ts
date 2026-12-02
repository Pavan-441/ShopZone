import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CartService } from '../core/cart.service';
import { ShopActions } from '../core/shop-actions.service';
import { ProductCard } from './product-card';

describe('ProductCard', () => {
  let fixture: ComponentFixture<ProductCard>;
  const product = { id: 7, name: 'Brooke Bond Tea', price: 140, category: 'Drinks', imageUrl: '' };

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [ProductCard],
      providers: [provideZonelessChangeDetection(), provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();
    fixture = TestBed.createComponent(ProductCard);
    fixture.componentRef.setInput('product', product);
    await fixture.whenStable();
  });

  const el = () => fixture.nativeElement as HTMLElement;

  it('shows name, category, price and a placeholder image when none is set', () => {
    expect(el().querySelector('.name')?.textContent).toContain('Brooke Bond Tea');
    expect(el().textContent).toContain('Drinks');
    expect(el().querySelector('.price')?.textContent).toContain('₹140');
    expect(el().querySelector('img')?.getAttribute('src')).toContain('data:image/svg+xml');
  });

  it('asks ShopActions to add the product', async () => {
    const actions = TestBed.inject(ShopActions);
    const spy = spyOn(actions, 'addToCart').and.resolveTo(true);
    (el().querySelector('.cta button') as HTMLButtonElement).click();
    await fixture.whenStable();
    expect(spy).toHaveBeenCalledWith(product);
  });

  it('switches to a quantity stepper once the product is in the cart', async () => {
    TestBed.inject(CartService).items.set([{ id: 1, quantity: 3, products: product }]);
    await fixture.whenStable();
    expect(el().querySelector('.qty span')?.textContent).toBe('3');
    expect(el().querySelector('.cta .btn-accent')).toBeNull();
  });
});
