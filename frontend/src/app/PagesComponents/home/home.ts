import { Component, OnInit, OnDestroy, ChangeDetectorRef } from '@angular/core';
import { RouterModule, Router, NavigationEnd } from '@angular/router';
import { CommonModule, DecimalPipe } from '@angular/common';
import { Navbar } from '../../ReusableComponents/navbar/navbar';
import { Footer } from '../../ReusableComponents/footer/footer';
import { DataService } from '../../data-service';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';

@Component({
  standalone: true,
  selector: 'app-home',
  imports: [RouterModule, CommonModule, DecimalPipe, Navbar, Footer],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home implements OnInit, OnDestroy {
  products: any[] = [];
  isLoading: boolean = false;
  errorMessage: string = '';

  readonly defaultImage: string = 'assets/ShopZone Logo.png';
  private routerSubscription?: Subscription;
  private productsSubscription?: Subscription;
  private isInitialLoad = true;

  constructor(
    private dataService: DataService,
    private router: Router,
    private cdr: ChangeDetectorRef
  ) {
    this.routerSubscription = this.router.events.pipe(
      filter(event => event instanceof NavigationEnd)
    ).subscribe((event: NavigationEnd) => {
      const url = event.urlAfterRedirects;
      if (url === '/' || url === '/home' || url === '') {
        if (!this.isInitialLoad) {
          this.fetchTrendingProducts();
        }
        this.isInitialLoad = false;
      }
    });
  }

  ngOnInit(): void {
    this.fetchTrendingProducts();
  }

  ngOnDestroy(): void {
    this.routerSubscription?.unsubscribe();
    this.productsSubscription?.unsubscribe();
  }

  fetchTrendingProducts(): void {
    this.isLoading = true;
    this.errorMessage = '';
    this.cdr.detectChanges();
    this.productsSubscription?.unsubscribe();
    this.productsSubscription = this.dataService.getProducts().subscribe({
      next: (data: any[]) => {
        this.isLoading = false;
        this.products = Array.isArray(data) ? data : [];
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMessage = 'Failed to load trending products.';
        console.error('Home: Error fetching products from backend:', err);
        this.products = [];
        this.cdr.detectChanges();
      }
    });
  }

  getProductImageUrl(imageUrl: string | null | undefined): string {
    if (!imageUrl || !imageUrl.trim()) {
      return this.defaultImage;
    }
    const trimmed = imageUrl.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
      return trimmed;
    }
    if (trimmed.startsWith('/assets/')) {
      return trimmed;
    }
    if (trimmed.startsWith('assets/')) {
      return '/' + trimmed;
    }
    if (trimmed.startsWith('/')) {
      return `http://localhost:8080${trimmed}`;
    }
    return `/assets/${trimmed}`;
  }

  onImageError(event: Event): void {
    const imgElement = event.target as HTMLImageElement;
    if (imgElement && !imgElement.src.includes('ShopZone%20Logo.png') && !imgElement.src.includes('ShopZone Logo.png')) {
      imgElement.src = this.defaultImage;
    } else if (imgElement) {
      imgElement.src = 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200"><rect width="200" height="200" fill="%23f1f5f9"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="sans-serif" font-size="14" fill="%2364748b">ShopZone</text></svg>';
    }
  }

  trackByProductId(index: number, product: any): any {
    return product?.id ?? index;
  }
}
