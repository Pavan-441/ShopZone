import { Directive, HostListener, computed, input, signal } from '@angular/core';
import { PLACEHOLDER_IMAGE } from '../core/catalog';

// <img [szImg]="url"> shows a neutral placeholder when the URL is missing or fails to load.
@Directive({
  selector: 'img[szImg]',
  host: { '[src]': 'src()', loading: 'lazy', decoding: 'async' }
})
export class ProductImage {
  readonly szImg = input<string | null | undefined>();
  private failed = signal<string | null>(null);

  protected src = computed(() => {
    const url = this.szImg()?.trim();
    return !url || this.failed() === url ? PLACEHOLDER_IMAGE : url;
  });

  @HostListener('error')
  onError(): void {
    this.failed.set(this.szImg()?.trim() ?? null);
  }
}
