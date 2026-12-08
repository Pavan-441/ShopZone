import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../core/api.service';
import { categoriesOf, filterProducts } from '../core/catalog';
import { CatalogService } from '../core/catalog.service';
import { Product } from '../core/models';
import { ToastService, errorMessage } from '../core/toast.service';
import { ProductImage } from '../shared/product-image';

@Component({
  selector: 'sz-admin-products',
  imports: [RouterLink, ReactiveFormsModule, CurrencyPipe, ProductImage],
  template: `
    <section class="card">
      <div class="card-head toolbar">
        <input class="input search" type="search" placeholder="Search products" aria-label="Search products" [value]="query()" (input)="query.set($any($event.target).value)" />
        <select class="select cat" [value]="category()" (change)="category.set($any($event.target).value)" aria-label="Filter by category">
          <option value="">All categories</option>
          @for (c of categories(); track c.name) { <option [value]="c.name" [selected]="c.name === category()">{{ c.name }} ({{ c.count }})</option> }
        </select>
        <span class="grow"></span>
        <button type="button" class="btn btn-accent" (click)="openNew()"><i class="fas fa-plus"></i> Add product</button>
      </div>

      @if (loading()) {
        <div class="card-body"><div class="skeleton" style="height: 240px"></div></div>
      } @else if (!visible().length) {
        <div class="empty"><div class="empty-icon"><i class="fas fa-boxes-stacked"></i></div><p>No products found.</p></div>
      } @else {
        <div class="table-wrap">
          <table class="table">
            <thead><tr><th>Product</th><th>Category</th><th>Price</th><th class="right">Actions</th></tr></thead>
            <tbody>
              @for (p of visible(); track p.id) {
                <tr>
                  <td>
                    <div class="row">
                      <img class="thumb" [szImg]="p.imageUrl" [alt]="p.name" />
                      <div>
                        <a [routerLink]="['/products', p.id]" target="_blank" class="strong">{{ p.name }}</a>
                        <div class="subtle clip">{{ p.description || 'No description' }}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    @if (p.category) { {{ p.category }} } @else { <span class="badge warning">Uncategorised</span> }
                  </td>
                  <td><strong>{{ p.price | currency: 'INR' : 'symbol' : '1.0-2' }}</strong></td>
                  <td class="right">
                    <button type="button" class="btn btn-outline btn-sm" (click)="openEdit(p)"><i class="fas fa-pen"></i> Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" (click)="confirmDelete.set(p)"><i class="fas fa-trash-can"></i></button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>

    @if (editing() !== undefined) {
      <div class="backdrop" role="dialog" aria-modal="true" aria-labelledby="pf-title">
        <form class="modal" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="card-head">
            <h2 id="pf-title">{{ editing() ? 'Edit product' : 'Add product' }}</h2>
            <button type="button" class="icon-btn" (click)="close()" aria-label="Close"><i class="fas fa-xmark"></i></button>
          </div>
          <div class="card-body form-grid">
            <div class="field span-2">
              <label for="pname">Product name</label>
              <input id="pname" class="input" formControlName="name" [class.invalid]="bad('name')" />
              @if (bad('name')) { <span class="field-error">Name is required.</span> }
            </div>
            <div class="field">
              <label for="price">Price (₹)</label>
              <input id="price" class="input" type="number" min="0" step="0.5" formControlName="price" [class.invalid]="bad('price')" />
              @if (bad('price')) { <span class="field-error">Enter a price greater than 0.</span> }
            </div>
            <div class="field">
              <label for="category">Category</label>
              <input id="category" class="input" formControlName="category" list="category-options" />
              <datalist id="category-options">@for (c of categories(); track c.name) { <option [value]="c.name" [selected]="c.name === category()"></option> }</datalist>
            </div>
            <div class="field span-2">
              <label for="image">Image URL</label>
              <div class="row img-row">
                <img class="thumb big" [szImg]="form.controls.imageUrl.value" alt="Preview" />
                <input id="image" class="input grow" formControlName="imageUrl" placeholder="https://…" />
              </div>
            </div>
            <div class="field span-2">
              <label for="desc">Description</label>
              <textarea id="desc" class="textarea" rows="3" formControlName="description"></textarea>
            </div>
          </div>
          <div class="card-head foot">
            <button type="button" class="btn btn-ghost" (click)="close()">Cancel</button>
            <button type="submit" class="btn btn-primary" [disabled]="saving()">
              @if (saving()) { <span class="spinner"></span> } {{ editing() ? 'Save changes' : 'Add product' }}
            </button>
          </div>
        </form>
      </div>
    }

    @if (confirmDelete(); as p) {
      <div class="backdrop" role="alertdialog" aria-modal="true" aria-labelledby="del-title">
        <div class="modal">
          <div class="card-body stack">
            <h2 id="del-title">Delete “{{ p.name }}”?</h2>
            <p class="muted">This removes it from the store. Past orders keep their item details. This can’t be undone.</p>
            <div class="row end">
              <button type="button" class="btn btn-ghost" (click)="confirmDelete.set(null)">Cancel</button>
              <button type="button" class="btn btn-danger" (click)="remove(p)" [disabled]="saving()">Delete product</button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styles: `
    .toolbar { flex-wrap: wrap; gap: 10px; }
    .search { max-width: 280px; min-height: 38px; }
    .cat { width: 200px; min-height: 38px; padding: 6px 10px; }
    .clip { max-width: 360px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .right { text-align: right; white-space: nowrap; }
    .right .btn + .btn { margin-left: 6px; }
    .thumb { width: 44px; height: 44px; object-fit: contain; border: 1px solid var(--border); border-radius: var(--radius-sm); background: #fff; flex-shrink: 0; }
    .thumb.big { width: 64px; height: 64px; }
    .img-row { align-items: center; gap: 12px; }
    .foot { border-top: 1px solid var(--border); border-bottom: 0; justify-content: flex-end; }
    .end { justify-content: flex-end; }
    .empty { padding: 32px; }
    @media (max-width: 700px) { .search, .cat { max-width: none; width: 100%; } }
  `
})
export class AdminProducts {
  private api = inject(ApiService);
  private fb = inject(FormBuilder);
  private toast = inject(ToastService);
  private catalog = inject(CatalogService);

  protected products = signal<Product[]>([]);
  protected loading = signal(true);
  protected query = signal('');
  protected category = signal('');
  protected editing = signal<Product | null | undefined>(undefined);
  protected confirmDelete = signal<Product | null>(null);
  protected saving = signal(false);

  protected categories = computed(() => categoriesOf(this.products()));
  protected visible = computed(() =>
    filterProducts(this.products(), { q: this.query(), category: this.category() || null, sort: 'name' })
  );

  protected form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    price: [0, [Validators.required, Validators.min(0.01)]],
    category: [''],
    imageUrl: [''],
    description: ['']
  });

  constructor() {
    this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    try {
      this.products.set(await firstValueFrom(this.api.getProducts()));
    } catch (e) {
      this.toast.error(errorMessage(e, 'Products could not be loaded.'));
    } finally {
      this.loading.set(false);
    }
  }

  bad(name: 'name' | 'price'): boolean {
    const c = this.form.controls[name];
    return c.invalid && c.touched;
  }

  openNew(): void {
    this.form.reset({ name: '', price: 0, category: this.category(), imageUrl: '', description: '' });
    this.editing.set(null);
  }

  openEdit(p: Product): void {
    this.form.reset({ name: p.name, price: p.price, category: p.category ?? '', imageUrl: p.imageUrl ?? '', description: p.description ?? '' });
    this.editing.set(p);
  }

  close(): void {
    this.editing.set(undefined);
  }

  async save(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const data = { name: v.name.trim(), price: Number(v.price), category: v.category.trim(), imageUrl: v.imageUrl.trim(), description: v.description.trim() };
    const current = this.editing();
    this.saving.set(true);
    try {
      const result = await firstValueFrom(current ? this.api.updateProduct({ ...data, id: current.id }) : this.api.createProduct(data));
      if (!/success/i.test(result)) throw { error: result };
      this.toast.success(current ? 'Product updated' : 'Product added');
      this.close();
      await this.load();
      this.catalog.load(true);
    } catch (e) {
      this.toast.error(errorMessage(e, 'Product could not be saved.'));
    } finally {
      this.saving.set(false);
    }
  }

  async remove(p: Product): Promise<void> {
    this.saving.set(true);
    try {
      const result = await firstValueFrom(this.api.deleteProduct(p.id));
      // The backend answers 200 with the error text when the delete fails (e.g. the product is in an order).
      if (!/success/i.test(result)) throw new Error(result);
      this.products.update(list => list.filter(x => x.id !== p.id));
      this.toast.success(`Deleted ${p.name}`);
      this.catalog.load(true);
    } catch (e) {
      this.toast.error('Product could not be deleted. It may be in a customer’s cart or past order.');
    } finally {
      this.saving.set(false);
      this.confirmDelete.set(null);
    }
  }
}
