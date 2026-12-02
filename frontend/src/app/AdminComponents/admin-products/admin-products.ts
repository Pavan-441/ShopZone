import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, NavigationEnd } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../data-service'; 
import { filter } from 'rxjs/operators';
import { Subscription } from 'rxjs';
import { environment } from '../../../environments/environment';

@Component({
  standalone: true,
  selector: 'app-admin-products',
  imports: [CommonModule, RouterModule, FormsModule],
  templateUrl: './admin-products.html',
  styleUrl: './admin-products.css'
})
export class AdminProducts implements OnInit, OnDestroy {
  products: any[] = [];
  selectedProduct: any = null;
  isEditing: boolean = false;
  message: string = '';
  messageType: 'success' | 'error' | 'info' | '' = '';
  private routerSubscription: Subscription | undefined;
  private productsSubscription: Subscription | undefined;
  private isInitialLoad = true;

  productForm: any = {
    id: null,
    name: '',
    description: '',
    price: 0,
    imageUrl: '',
    category: ''
  };

  constructor(
    private http: HttpClient,
    private router: Router,
    private dataService: DataService,
    private cdr: ChangeDetectorRef
  ) {
    this.routerSubscription = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: NavigationEnd) => {
      if (event.urlAfterRedirects === '/admin-products') {
        if (!this.isInitialLoad) {
          console.log('NavigationEnd event for /admin-products detected. Checking login and loading products...');
          this.checkAdminLoginAndLoadProducts();
        }
        this.isInitialLoad = false;
      }
    });
  }

  ngOnInit(): void {
    console.log('AdminProducts ngOnInit called. Checking login and loading products...');
    this.checkAdminLoginAndLoadProducts();
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe();
    this.productsSubscription?.unsubscribe();
  }

  checkAdminLoginAndLoadProducts(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return;
    }
    const isAdminLoggedIn = localStorage.getItem('isAdminLoggedIn');
    console.log('checkAdminLoginAndLoadProducts: isAdminLoggedIn from localStorage:', isAdminLoggedIn);

    if (isAdminLoggedIn !== 'true') {
      this.showMessage("Access Denied. Please log in as an admin.", 'error');
      // Only navigate if not already on the admin login page to avoid loop
      if (this.router.url !== '/admin') {
        this.router.navigate(['/admin']);
      }
      this.cdr.detectChanges();
      return;
    }
    this.loadProducts();
  }

  loadProducts(): void {
    console.log('loadProducts method called.');
    this.productsSubscription?.unsubscribe();
    this.productsSubscription = this.dataService.getProducts().subscribe({
      next: (data: any[]) => {
        console.log("Fetched products successfully:", data);
        this.products = data || [];
        this.clearMessage();
        if (this.products.length === 0) {
          this.showMessage("No products found in the database.", 'info');
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error("Error loading products:", err);
        this.showMessage("Failed to load products: " + (err.error?.message || "Server error. Please check backend."), 'error');
        this.products = [];
        this.cdr.detectChanges();
      }
    });
  }

  submitProductForm(): void {
    this.clearMessage();
    if (!this.productForm.name || !this.productForm.price || this.productForm.price <= 0) {
      this.showMessage("Product name and a valid price are required.", 'error');
      return;
    }

    if (this.isEditing) {
      this.updateProduct();
    } else {
      this.addProduct();
    }
  }

  addProduct(): void {
    this.http.post(`${environment.apiBaseUrl}/products`, this.productForm, { responseType: 'text' }).subscribe({
      next: (response) => {
        this.showMessage(response, 'success');
        this.loadProducts();
        this.resetForm();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error("Error adding product:", err);
        this.showMessage("Failed to add product: " + (err.error || "Server error."), 'error');
        this.cdr.detectChanges();
      }
    });
  }

  editProduct(product: any): void {
    this.selectedProduct = { ...product };
    this.productForm = { ...product };
    this.isEditing = true;
    this.clearMessage();
    this.cdr.detectChanges();
  }

  updateProduct(): void {
    this.http.put(`${environment.apiBaseUrl}/products/${this.productForm.id}`, this.productForm, { responseType: 'text' }).subscribe({
      next: (response) => {
        this.showMessage(response, 'success');
        this.loadProducts();
        this.resetForm();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error("Error updating product:", err);
        this.showMessage("Failed to update product: " + (err.error || "Server error."), 'error');
        this.cdr.detectChanges();
      }
    });
  }

  deleteProduct(productId: number): void {
    if (confirm("Are you sure you want to delete this product?")) {
      this.http.delete(`${environment.apiBaseUrl}/products/${productId}`, { responseType: 'text' }).subscribe({
        next: (response) => {
          this.showMessage(response, 'success');
          this.loadProducts();
          this.resetForm();
          this.cdr.detectChanges();
        },
        error: (err) => {
          console.error("Error deleting product:", err);
          this.showMessage("Failed to delete product: " + (err.error || "Server error."), 'error');
          this.cdr.detectChanges();
        }
      });
    }
  }

  resetForm(): void {
    this.selectedProduct = null;
    this.isEditing = false;
    this.productForm = {
      id: null,
      name: '',
      description: '',
      price: 0,
      imageUrl: '',
      category: ''
    };
    this.clearMessage();
    this.cdr.detectChanges();
  }

  logoutAdmin(): void {
    localStorage.removeItem('isAdminLoggedIn');
    localStorage.removeItem('adminEmail');
    this.router.navigate(['/admin']);
    this.showMessage("Logged out successfully!", 'success');
    this.cdr.detectChanges();
  }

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
}