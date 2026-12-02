import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { DataService } from '../../data-service';

import { Home } from './home';

describe('Home', () => {
  let component: Home;
  let fixture: ComponentFixture<Home>;
  let dataService: DataService;

  const mockProducts = [
    { id: 1, name: 'Dabur Red Paste', price: 95.0, imageUrl: 'assets/dabur.jpg', category: 'Powders' },
    { id: 2, name: 'Coca Cola 2L', price: 85.0, imageUrl: 'assets/Cococola.jpg', category: 'Drinks' },
    { id: 3, name: 'Dairy Milk Silk', price: 175.0, imageUrl: 'https://example.com/dairy.jpg', category: 'Snacks' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Home],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: class {} }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        DataService
      ]
    })
    .compileComponents();

    dataService = TestBed.inject(DataService);
    spyOn(dataService, 'getProducts').and.returnValue(of(mockProducts));

    fixture = TestBed.createComponent(Home);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should fetch products on init', () => {
    expect(component.products.length).toBe(3);
    expect(component.isLoading).toBeFalse();
  });

  it('should correctly format product image URLs', () => {
    expect(component.getProductImageUrl('https://example.com/img.jpg')).toBe('https://example.com/img.jpg');
    expect(component.getProductImageUrl('http://example.com/img.jpg')).toBe('http://example.com/img.jpg');
    expect(component.getProductImageUrl('data:image/png;base64,...')).toBe('data:image/png;base64,...');
    expect(component.getProductImageUrl('/assets/dabur.jpg')).toBe('/assets/dabur.jpg');
    expect(component.getProductImageUrl('assets/dabur.jpg')).toBe('/assets/dabur.jpg');
    expect(component.getProductImageUrl('dabur.jpg')).toBe('/assets/dabur.jpg');
    expect(component.getProductImageUrl('/images/prod.jpg')).toBe('http://localhost:8080/images/prod.jpg');
    expect(component.getProductImageUrl(null)).toBe(component.defaultImage);
    expect(component.getProductImageUrl(undefined)).toBe(component.defaultImage);
    expect(component.getProductImageUrl('')).toBe(component.defaultImage);
    expect(component.getProductImageUrl('   ')).toBe(component.defaultImage);
  });

  it('should handle image error fallback to default image and then to SVG', () => {
    const img = document.createElement('img');
    img.src = 'https://broken-image.com/test.jpg';
    const event = { target: img } as unknown as Event;

    // First error: fallback to defaultImage
    component.onImageError(event);
    expect(img.src).toContain('ShopZone');

    // Second error (simulating defaultImage failing too): fallback to inline SVG
    component.onImageError(event);
    expect(img.src).toContain('data:image/svg+xml');
  });

  it('should handle error when fetching products fails', () => {
    dataService.getProducts = jasmine.createSpy().and.returnValue(throwError(() => new Error('Network error')));
    component.fetchTrendingProducts();

    expect(component.products).toEqual([]);
    expect(component.isLoading).toBeFalse();
    expect(component.errorMessage).toBe('Failed to load trending products.');
  });

  it('should track products by id or index', () => {
    expect(component.trackByProductId(0, { id: 42 })).toBe(42);
    expect(component.trackByProductId(5, null)).toBe(5);
  });
});
