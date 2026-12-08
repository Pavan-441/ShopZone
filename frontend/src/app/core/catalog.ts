import { AddressFields, CartItem, Order, OrderItem, Product } from './models';

export type SortKey = 'relevance' | 'price_asc' | 'price_desc' | 'newest' | 'name';

export interface ProductFilter {
  q?: string | null;
  category?: string | null;
  min?: number | null;
  max?: number | null;
  sort?: SortKey | string | null;
}

export const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'relevance', label: 'Relevance' },
  { key: 'price_asc', label: 'Price: Low to High' },
  { key: 'price_desc', label: 'Price: High to Low' },
  { key: 'newest', label: 'Newest First' },
  { key: 'name', label: 'Name: A to Z' }
];

export const PRICE_RANGES: { label: string; min: number | null; max: number | null }[] = [
  { label: 'Under ₹25', min: null, max: 25 },
  { label: '₹25 – ₹50', min: 25, max: 50 },
  { label: '₹50 – ₹100', min: 50, max: 100 },
  { label: 'Over ₹100', min: 100, max: null }
];

export const PLACEHOLDER_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">' +
      '<rect width="240" height="240" fill="#f1f5f9"/>' +
      '<path d="M88 96h64l-6 56H94z" fill="none" stroke="#94a3b8" stroke-width="6" stroke-linejoin="round"/>' +
      '<path d="M104 96v-8a16 16 0 0 1 32 0v8" fill="none" stroke="#94a3b8" stroke-width="6"/>' +
      '</svg>'
  );

export function sameCategory(a?: string | null, b?: string | null): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

export function categoriesOf(products: Product[]): { name: string; count: number }[] {
  const map = new Map<string, { name: string; count: number }>();
  for (const p of products) {
    const name = p.category?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    const entry = map.get(key) ?? { name, count: 0 };
    entry.count++;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function filterProducts(products: Product[], f: ProductFilter): Product[] {
  const q = f.q?.trim().toLowerCase();
  let result = products.filter(p => {
    if (f.category && !sameCategory(p.category, f.category)) return false;
    if (f.min != null && p.price < f.min) return false;
    if (f.max != null && p.price > f.max) return false;
    if (q) {
      const haystack = `${p.name} ${p.description ?? ''} ${p.category ?? ''}`.toLowerCase();
      return q.split(/\s+/).every(term => haystack.includes(term));
    }
    return true;
  });

  switch (f.sort) {
    case 'price_asc':
      result = [...result].sort((a, b) => a.price - b.price);
      break;
    case 'price_desc':
      result = [...result].sort((a, b) => b.price - a.price);
      break;
    case 'newest':
      result = [...result].sort((a, b) => b.id - a.id);
      break;
    case 'name':
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
      break;
  }
  return result;
}

export function categoryIcon(category?: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (/drink|beverage|juice|tea|coffee/.test(c)) return 'fa-mug-hot';
  if (/dair|diary|milk/.test(c)) return 'fa-cheese';
  if (/chocolate|sweet|candy/.test(c)) return 'fa-candy-cane';
  if (/snack|biscuit|chip/.test(c)) return 'fa-cookie-bite';
  if (/soap|wash|clean/.test(c)) return 'fa-soap';
  if (/personal|care|tooth|beauty/.test(c)) return 'fa-pump-soap';
  if (/station|pen|book/.test(c)) return 'fa-pencil';
  if (/fruit|veg/.test(c)) return 'fa-apple-whole';
  return 'fa-basket-shopping';
}

export function cartSubtotal(items: CartItem[]): number {
  return items.reduce((sum, i) => sum + (i.products?.price ?? 0) * i.quantity, 0);
}

export function itemCount(items: { quantity: number }[]): number {
  return items.reduce((sum, i) => sum + (i.quantity || 0), 0);
}

export function orderItemName(i: OrderItem): string {
  return i.productName ?? i.product?.name ?? 'Item';
}

export function orderItemPrice(i: OrderItem): number {
  return i.productPrice ?? i.product?.price ?? 0;
}

export function orderItemImage(i: OrderItem): string | undefined {
  return i.productImageUrl ?? i.product?.imageUrl;
}

export function orderItemProductId(i: OrderItem): number | undefined {
  return i.product?.id;
}

export function orderTitle(o: Order): string {
  const items = o.orderItems ?? [];
  if (!items.length) return `Order #${o.id}`;
  const first = orderItemName(items[0]);
  return items.length > 1 ? `${first} and ${items.length - 1} more` : first;
}

export const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Order placed',
  PROCESSING: 'Processing',
  SHIPPED: 'Shipped',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled'
};

export const PAYMENT_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  PAID: 'Paid',
  FAILED: 'Failed',
  REFUND_PENDING: 'Refund pending'
};

export const CANCELLABLE_STATUSES = ['PENDING', 'PROCESSING'];

export function canCancel(o: Order): boolean {
  return CANCELLABLE_STATUSES.includes(o.orderStatus?.toUpperCase());
}

export function formatAddress(a: AddressFields): string {
  return `${a.street}, ${a.city}, ${a.state} – ${a.pinCode}`;
}

export function statusTone(status?: string): 'success' | 'info' | 'warning' | 'danger' | 'neutral' {
  switch (status?.toUpperCase()) {
    case 'DELIVERED':
    case 'PAID':
      return 'success';
    case 'SHIPPED':
    case 'PROCESSING':
      return 'info';
    case 'PENDING':
    case 'REFUND_PENDING':
      return 'warning';
    case 'CANCELLED':
    case 'FAILED':
      return 'danger';
    default:
      return 'neutral';
  }
}

// Shipping address is stored as one string; the recipient is appended in parentheses at checkout.
export function splitAddress(raw: string): { recipient?: string; address: string } {
  const m = raw?.match(/^(.*)\s+\(Recipient:\s*(.+)\)\s*$/);
  return m ? { address: m[1], recipient: m[2] } : { address: raw ?? '' };
}
