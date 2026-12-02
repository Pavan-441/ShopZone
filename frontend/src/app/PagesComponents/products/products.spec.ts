import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { Products } from './products';
import { DataService } from '../../data-service';

describe('Products', () => {
  let component: Products;
  let fixture: ComponentFixture<Products>;
  let dataService: DataService;

  const mockProducts = [
    { id: 1, name: 'Apple Juice', description: 'Fresh apple juice', price: 50, category: 'Drinks' },
    { id: 2, name: 'Orange Soda', description: 'Bubbly orange soda', price: 30, category: 'Drinks' },
    { id: 3, name: 'Bath Soap', description: 'Gentle bath soap', price: 40, category: 'Soaps' },
    { id: 4, name: 'Dish Liquid', description: 'Clean dish liquid', price: 90, category: 'Liquids' },
    { id: 5, name: 'Washing Powder', description: 'Laundry detergent', price: 120, category: 'Powders' },
    { id: 6, name: 'Hand Sanitizer', description: 'Alcohol based', price: 80, category: 'Healthcare' }
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Products],
      providers: [
        provideZonelessChangeDetection(),
        DataService,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([])
      ]
    })
    .compileComponents();

    dataService = TestBed.inject(DataService);
    spyOn(dataService, 'getProducts').and.returnValue(of(mockProducts));

    fixture = TestBed.createComponent(Products);
    component = fixture.componentInstance;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should dynamically extract categories including predefined and product-specific ones', () => {
    component.products = mockProducts;
    component.extractCategories();

    expect(component.categories).toContain('Drinks');
    expect(component.categories).toContain('Soaps');
    expect(component.categories).toContain('Liquids');
    expect(component.categories).toContain('Powders');
    expect(component.categories).toContain('Healthcare');
  });

  it('should calculate category counts correctly', () => {
    component.products = mockProducts;

    expect(component.getCategoryCount('Drinks')).toBe(2);
    expect(component.getCategoryCount('Soaps')).toBe(1);
    expect(component.getCategoryCount('NonExistent')).toBe(0);
  });

  it('should filter products when a category is selected', () => {
    component.products = mockProducts;
    component.selectedCategory = 'drinks';
    component.applyFiltersAndSort();

    expect(component.filteredProductsList.length).toBe(2);
    expect(component.filteredProductsList.every(p => p.category === 'Drinks')).toBeTrue();
  });

  it('should filter products by category and search text simultaneously', () => {
    component.products = mockProducts;
    component.selectedCategory = 'drinks';
    component.searchText = 'apple';
    component.applyFiltersAndSort();

    expect(component.filteredProductsList.length).toBe(1);
    expect(component.filteredProductsList[0].name).toBe('Apple Juice');
  });

  it('should sort products correctly within filtered category', () => {
    component.products = mockProducts;
    component.selectedCategory = 'drinks';
    component.sortBy = 'priceAsc';
    component.applyFiltersAndSort();

    expect(component.filteredProductsList.length).toBe(2);
    expect(component.filteredProductsList[0].price).toBe(30);
    expect(component.filteredProductsList[1].price).toBe(50);

    component.sortBy = 'priceDesc';
    component.applyFiltersAndSort();
    expect(component.filteredProductsList[0].price).toBe(50);
    expect(component.filteredProductsList[1].price).toBe(30);
  });

  it('should reset filters back to all categories and default sort', () => {
    component.products = mockProducts;
    component.selectedCategory = 'drinks';
    component.searchText = 'apple';
    component.sortBy = 'priceAsc';

    component.resetFilters();

    expect(component.selectedCategory).toBe('all');
    expect(component.searchText).toBe('');
    expect(component.sortBy).toBe('relevance');
    expect(component.filteredProductsList.length).toBe(mockProducts.length);
  });

  it('should select a category via selectCategory method', () => {
    component.products = mockProducts;
    component.selectCategory('soaps');

    expect(component.selectedCategory).toBe('soaps');
    expect(component.filteredProductsList.length).toBe(1);
    expect(component.filteredProductsList[0].name).toBe('Bath Soap');
  });

  it('should fetch and display products immediately on getAllProducts', () => {
    component.getAllProducts();
    expect(component.products.length).toBe(mockProducts.length);
    expect(component.filteredProductsList.length).toBe(mockProducts.length);
  });

  it('should handle getAllProducts error gracefully', () => {
    (dataService.getProducts as jasmine.Spy).and.returnValue(of(null as any));
    component.getAllProducts();
    expect(component.products).toEqual([]);
    expect(component.filteredProductsList).toEqual([]);
  });
});
