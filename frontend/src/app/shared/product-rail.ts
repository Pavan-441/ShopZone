import { Component, ElementRef, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Product } from '../core/models';
import { ProductCard } from './product-card';

@Component({
  selector: 'sz-product-rail',
  imports: [RouterLink, ProductCard],
  host: { class: 'card' },
  template: `
    <div class="card-head">
      <div>
        <h2>{{ title() }}</h2>
        @if (subtitle()) { <p class="subtle">{{ subtitle() }}</p> }
      </div>
      <div class="row">
        @if (link()) {
          <a class="btn btn-primary btn-sm" [routerLink]="link()" [queryParams]="linkParams()">View all</a>
        }
        <button type="button" class="icon-btn nav" (click)="scroll(-1)" aria-label="Scroll left"><i class="fas fa-chevron-left"></i></button>
        <button type="button" class="icon-btn nav" (click)="scroll(1)" aria-label="Scroll right"><i class="fas fa-chevron-right"></i></button>
      </div>
    </div>
    <div class="track" #track>
      @for (p of products(); track p.id) {
        <sz-product-card [product]="p" />
      }
    </div>
  `,
  styles: `
    :host { display: block; overflow: hidden; }
    .track {
      display: grid; grid-auto-flow: column; grid-auto-columns: 190px; gap: 12px;
      overflow-x: auto; padding: 16px 20px 20px; scroll-snap-type: x proximity; scrollbar-width: thin;
    }
    .track > * { scroll-snap-align: start; }
    @media (max-width: 640px) { .nav { display: none; } .track { grid-auto-columns: 160px; padding: 12px; } }
  `
})
export class ProductRail {
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly products = input.required<Product[]>();
  readonly link = input<string>();
  readonly linkParams = input<Record<string, string>>();
  private track = viewChild.required<ElementRef<HTMLElement>>('track');

  scroll(dir: number): void {
    const el = this.track().nativeElement;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: 'smooth' });
  }
}
