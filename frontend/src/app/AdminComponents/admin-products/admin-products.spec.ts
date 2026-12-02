import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { DataService } from '../../data-service';

import { AdminProducts } from './admin-products';

describe('AdminProducts', () => {
  let component: AdminProducts;
  let fixture: ComponentFixture<AdminProducts>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminProducts],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([{ path: '**', component: class {} }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        DataService
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AdminProducts);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should load products when admin is logged in', () => {
    const dataService = TestBed.inject(DataService);
    const mockProducts = [
      { id: 1, name: 'Product 1', price: 10, category: 'Drinks' },
      { id: 2, name: 'Product 2', price: 20, category: 'Soaps' }
    ];
    spyOn(dataService, 'getProducts').and.returnValue(of(mockProducts));
    spyOn(localStorage, 'getItem').and.callFake((key: string) => {
      if (key === 'isAdminLoggedIn') return 'true';
      return null;
    });

    component.checkAdminLoginAndLoadProducts();

    expect(component.products.length).toBe(2);
    expect(component.products[0].name).toBe('Product 1');
  });
});
