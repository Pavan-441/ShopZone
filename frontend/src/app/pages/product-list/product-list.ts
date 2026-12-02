import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PRICE_RANGES, SORT_OPTIONS, filterProducts } from '../../core/catalog';
import { CatalogService } from '../../core/catalog.service';
import { ProductCard } from '../../shared/product-card';

type Params = Record<string, string | null>;

function toNumber(v: string | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return isNaN(n) ? null : n;
}

@Component({
  selector: 'sz-product-list',
  imports: [RouterLink, NgTemplateOutlet, ProductCard],
  templateUrl: './product-list.html',
  styleUrl: './product-list.css'
})
export class ProductList {
  // Bound from query params via withComponentInputBinding().
  readonly q = input<string>();
  readonly category = input<string>();
  readonly sort = input<string>();
  readonly min = input<string>();
  readonly max = input<string>();

  protected catalog = inject(CatalogService);
  private router = inject(Router);
  protected readonly sortOptions = SORT_OPTIONS;
  protected readonly priceRanges = PRICE_RANGES;
  protected filtersOpen = signal(false);

  protected minPrice = computed(() => toNumber(this.min()));
  protected maxPrice = computed(() => toNumber(this.max()));
  protected activeSort = computed(() => this.sort() || 'relevance');

  protected results = computed(() =>
    filterProducts(this.catalog.products(), {
      q: this.q(),
      category: this.category(),
      min: this.minPrice(),
      max: this.maxPrice(),
      sort: this.activeSort()
    })
  );

  // Counts reflect the current search and price filters, so a category never promises results it can't show.
  protected categoryCounts = computed(() => {
    const base = filterProducts(this.catalog.products(), { q: this.q(), min: this.minPrice(), max: this.maxPrice() });
    return this.catalog.categories().map(c => ({
      name: c.name,
      count: base.filter(p => p.category?.trim().toLowerCase() === c.name.toLowerCase()).length
    }));
  });

  protected heading = computed(() => {
    if (this.q()) return `Results for “${this.q()}”`;
    return this.category() || 'All products';
  });

  protected hasFilters = computed(() => !!(this.q() || this.category() || this.min() || this.max()));

  constructor() {
    this.catalog.load();
  }

  update(params: Params): void {
    this.router.navigate(['/products'], { queryParams: params, queryParamsHandling: 'merge' });
  }

  isRange(r: { min: number | null; max: number | null }): boolean {
    return r.min === this.minPrice() && r.max === this.maxPrice();
  }

  setRange(r: { min: number | null; max: number | null }): void {
    this.update(this.isRange(r) ? { min: null, max: null } : { min: r.min?.toString() ?? null, max: r.max?.toString() ?? null });
  }

  applyCustomRange(minValue: string, maxValue: string): void {
    let min = toNumber(minValue);
    let max = toNumber(maxValue);
    if (min != null && max != null && min > max) [min, max] = [max, min];
    this.update({ min: min?.toString() ?? null, max: max?.toString() ?? null });
  }

  clearAll(): void {
    this.router.navigate(['/products'], { queryParams: this.sort() ? { sort: this.sort() } : {} });
  }

  priceLabel(): string {
    const min = this.minPrice();
    const max = this.maxPrice();
    if (min != null && max != null) return `₹${min} – ₹${max}`;
    if (min != null) return `Over ₹${min}`;
    return `Under ₹${max}`;
  }
}
