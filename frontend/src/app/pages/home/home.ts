import { isPlatformBrowser } from '@angular/common';
import { Component, DestroyRef, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { categoryIcon, sameCategory } from '../../core/catalog';
import { CatalogService } from '../../core/catalog.service';
import { ProductRail } from '../../shared/product-rail';

interface Slide {
  title: string;
  text: string;
  cta: string;
  link: string;
  params?: Record<string, string>;
  theme: 'photo' | 'orange' | 'blue';
}

@Component({
  selector: 'sz-home',
  imports: [RouterLink, ProductRail],
  templateUrl: './home.html',
  styleUrl: './home.css'
})
export class Home {
  protected catalog = inject(CatalogService);
  protected readonly categoryIcon = categoryIcon;
  protected active = signal(0);
  private paused = false;

  protected slides = computed(() => {
    const [first, second] = this.catalog.categories();
    const slides: Slide[] = [
      {
        title: 'Everyday essentials, delivered free',
        text: 'Groceries, snacks and personal care from brands you trust — straight to your door.',
        cta: 'Start shopping',
        link: '/products',
        theme: 'photo'
      },
      {
        title: first ? `Stock up on ${first.name}` : 'Stock up for the week',
        text: 'Fill your pantry in a few taps and pay the way you like.',
        cta: first ? `Shop ${first.name}` : 'Browse products',
        link: '/products',
        params: first ? { category: first.name } : undefined,
        theme: 'orange'
      },
      {
        title: 'Pay on delivery, or online',
        text: second ? `Try our ${second.name} range — UPI, cards, netbanking or cash.` : 'UPI, cards, netbanking or cash — your choice.',
        cta: 'Explore deals',
        link: '/products',
        params: { sort: 'price_asc' },
        theme: 'blue'
      }
    ];
    return slides;
  });

  protected bestValue = computed(() =>
    [...this.catalog.products()].filter(p => p.price <= 50).sort((a, b) => a.price - b.price).slice(0, 12)
  );

  protected categoryRails = computed(() =>
    this.catalog
      .categories()
      .filter(c => c.count >= 2)
      .slice(0, 4)
      .map(c => ({ name: c.name, products: this.catalog.products().filter(p => sameCategory(p.category, c.name)) }))
  );

  constructor() {
    this.catalog.load();
    if (isPlatformBrowser(inject(PLATFORM_ID))) {
      const timer = setInterval(() => !this.paused && this.next(), 6000);
      inject(DestroyRef).onDestroy(() => clearInterval(timer));
    }
  }

  next(): void {
    this.active.set((this.active() + 1) % this.slides().length);
  }

  prev(): void {
    this.active.set((this.active() - 1 + this.slides().length) % this.slides().length);
  }

  pause(value: boolean): void {
    this.paused = value;
  }
}
