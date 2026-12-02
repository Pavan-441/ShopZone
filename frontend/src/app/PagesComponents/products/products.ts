import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core'; // Added OnDestroy & ChangeDetectorRef
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { Navbar } from '../../ReusableComponents/navbar/navbar';
import { Footer } from '../../ReusableComponents/footer/footer';
import { CommonModule, NgFor, DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../data-service';
import { HttpClient } from '@angular/common/http';
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs'; // Import Subscription

@Component({
  standalone: true,
  selector: 'app-products',
  imports: [RouterModule, Navbar, Footer, CommonModule, FormsModule, DecimalPipe],
  templateUrl: './products.html',
  styleUrl: './products.css'
})
export class Products implements OnInit, OnDestroy { // Implemented OnDestroy

  products: any[] = [];
  filteredProductsList: any[] = [];
  categories: string[] = ['Drinks', 'Soaps', 'Liquids', 'Powders'];
  searchText: string = '';
  selectedCategory: string = 'all';
  sortBy: string = 'relevance';

  message: string = '';
  messageType: 'success' | 'error' | 'info' | '' = '';
  private routerSubscription: Subscription | undefined;
  private productsSubscription: Subscription | undefined;
  private isInitialLoad = true;

  constructor(
    private http: HttpClient,
    private dataService: DataService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {
    // Subscribe to router events to reload products when re-navigating to this page
    this.routerSubscription = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: NavigationEnd) => {
      if (event.urlAfterRedirects.startsWith('/products')) {
        if (!this.isInitialLoad) {
          console.log('ProductsComponent: NavigationEnd event detected. Reloading products...');
          this.getAllProducts();
        }
        this.isInitialLoad = false;
      }
    });
  }

  ngOnInit(): void {
    console.log('ProductsComponent: ngOnInit called. Initial product load...');
    this.getAllProducts();
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe(); // Unsubscribe to prevent memory leaks
    this.productsSubscription?.unsubscribe();
  }

  getAllProducts(): void {
    console.log('ProductsComponent: Fetching all products...');
    this.productsSubscription?.unsubscribe();
    this.productsSubscription = this.dataService.getProducts().subscribe({
      next: (data: any[]) => {
        this.products = data || [];
        this.extractCategories();
        this.applyFiltersAndSort(); // Apply filters/sort immediately after fetching
        console.log("ProductsComponent: Fetched all products successfully:", this.products);
        if (this.products.length === 0) {
          this.showMessage("No products available.", 'info');
        } else {
          this.clearMessage();
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error("ProductsComponent: Error loading products:", err);
        this.showMessage("Failed to load products: " + (err.error?.message || "Server error. Please check backend."), 'error');
        this.products = [];
        this.filteredProductsList = [];
        this.cdr.detectChanges();
      }
    });
  }

  extractCategories(): void {
    const predefinedCategories = ['Drinks', 'Soaps', 'Liquids', 'Powders'];
    const categoryMap = new Map<string, string>();

    // Seed predefined categories
    for (const cat of predefinedCategories) {
      categoryMap.set(cat.toLowerCase(), cat);
    }

    // Dynamically derive from loaded products
    if (Array.isArray(this.products)) {
      for (const product of this.products) {
        if (product?.category && typeof product.category === 'string') {
          const trimmed = product.category.trim();
          if (trimmed.length > 0) {
            const lower = trimmed.toLowerCase();
            if (!categoryMap.has(lower)) {
              const formatted = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
              categoryMap.set(lower, formatted);
            }
          }
        }
      }
    }

    this.categories = Array.from(categoryMap.values()).sort((a, b) => a.localeCompare(b));
  }

  getCategoryCount(categoryName: string): number {
    if (!categoryName || !Array.isArray(this.products)) return 0;
    const lower = categoryName.trim().toLowerCase();
    return this.products.filter(p =>
      p?.category && typeof p.category === 'string' && p.category.trim().toLowerCase() === lower
    ).length;
  }

  selectCategory(category: string): void {
    this.selectedCategory = category ? category.trim().toLowerCase() : 'all';
    this.applyFiltersAndSort();
  }

  resetFilters(): void {
    this.selectedCategory = 'all';
    this.searchText = '';
    this.sortBy = 'relevance';
    this.applyFiltersAndSort();
  }

  applyFiltersAndSort(): void {
    let tempProducts = Array.isArray(this.products) ? [...this.products] : [];

    if (this.selectedCategory && this.selectedCategory !== 'all') {
      const targetCategory = this.selectedCategory.trim().toLowerCase();
      tempProducts = tempProducts.filter(product =>
        product?.category && typeof product.category === 'string' && product.category.trim().toLowerCase() === targetCategory
      );
    }

    if (this.searchText && this.searchText.trim()) {
      const search = this.searchText.trim().toLowerCase();
      tempProducts = tempProducts.filter((product: any) =>
        (product.name && String(product.name).toLowerCase().includes(search)) ||
        (product.description && String(product.description).toLowerCase().includes(search)) ||
        (product.category && String(product.category).toLowerCase().includes(search))
      );
    }

    switch (this.sortBy) {
      case 'priceAsc':
        tempProducts.sort((a, b) => (Number(a.price) || 0) - (Number(b.price) || 0));
        break;
      case 'priceDesc':
        tempProducts.sort((a, b) => (Number(b.price) || 0) - (Number(a.price) || 0));
        break;
      case 'newest':
        tempProducts.sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
        break;
      case 'relevance':
      default:
        break;
    }

    this.filteredProductsList = tempProducts;
    console.log('ProductsComponent: Applied filters and sort. Displaying:', this.filteredProductsList.length, 'products.');

    if (this.filteredProductsList.length === 0 && (this.searchText || this.selectedCategory !== 'all')) {
      this.showMessage("No products found matching your criteria.", 'info');
    } else if (this.products.length > 0 && this.messageType !== 'success') { // Only clear if not a persistent success message
      this.clearMessage();
    }
    this.cdr.detectChanges();
  }

  onSearchChange(): void {
    this.applyFiltersAndSort();
  }

  onCategoryChange(): void {
    this.applyFiltersAndSort();
  }

  onSortChange(): void {
    this.applyFiltersAndSort();
  }

  addToCart(product: any): void {
    const isLoggedIn = localStorage.getItem('isLoggedIn') === 'true';
    const userId = localStorage.getItem('userId');

    if (!isLoggedIn || !userId) {
      this.showMessage("Please login first to add items to cart.", 'error');
      this.router.navigate(['/login']);
      return;
    }

    const cartItemDTO = {
      userId: +userId,
      productId: product.id,
      quantity: 1
    };

    this.dataService.addToCart(cartItemDTO).subscribe({
      next: (response) => {
        this.showMessage(response, 'success');
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error("ProductsComponent: Error adding to cart:", err);
        this.showMessage("Failed to add to cart: " + (err.error?.message || "Server error."), 'error');
        this.cdr.detectChanges();
      }
    });
  }

  // Helper methods for messages
  showMessage(msg: string, type: 'success' | 'error' | 'info'): void {
    this.message = msg;
    this.messageType = type;
    this.cdr.detectChanges();
    setTimeout(() => {
      this.clearMessage();
    }, 3000);
  }

  clearMessage(): void {
    this.message = '';
    this.messageType = '';
    this.cdr.detectChanges();
  }

  // TrackBy function for *ngFor performance
  trackByProductId(index: number, product: any): number {
    return product.id;
  }
}