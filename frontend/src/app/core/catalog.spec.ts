import { categoriesOf, filterProducts, orderTitle, splitAddress, statusTone } from './catalog';
import { Order, Product } from './models';

const products: Product[] = [
  { id: 1, name: 'Thums Up 1L', price: 48, category: 'Drinks', description: 'Taste the thunder' },
  { id: 2, name: 'Milk', price: 9, category: 'Dairy' },
  { id: 3, name: 'Coca-Cola 750ml', price: 40, category: 'drinks ', description: 'Classic cola' },
  { id: 4, name: 'Red Bull', price: 125, category: 'Drinks' },
  { id: 5, name: 'Pencils', price: 50 }
];

describe('catalog helpers', () => {
  it('filters by category case-insensitively and ignores surrounding spaces', () => {
    expect(filterProducts(products, { category: 'DRINKS' }).map(p => p.id)).toEqual([1, 3, 4]);
  });

  it('filters by price range inclusively', () => {
    expect(filterProducts(products, { min: 40, max: 50 }).map(p => p.id)).toEqual([1, 3, 5]);
    expect(filterProducts(products, { max: 10 }).map(p => p.id)).toEqual([2]);
  });

  it('matches every search term across name, description and category', () => {
    expect(filterProducts(products, { q: 'cola classic' }).map(p => p.id)).toEqual([3]);
    expect(filterProducts(products, { q: 'drinks thunder' }).map(p => p.id)).toEqual([1]);
    expect(filterProducts(products, { q: 'nothing-like-this' })).toEqual([]);
  });

  it('sorts without mutating the input', () => {
    const copy = [...products];
    expect(filterProducts(products, { sort: 'price_asc' }).map(p => p.price)).toEqual([9, 40, 48, 50, 125]);
    expect(filterProducts(products, { sort: 'price_desc' })[0].id).toBe(4);
    expect(filterProducts(products, { sort: 'newest' })[0].id).toBe(5);
    expect(filterProducts(products, { sort: 'name' })[0].name).toBe('Coca-Cola 750ml');
    expect(products).toEqual(copy);
  });

  it('groups categories, merging case variants and skipping blanks', () => {
    expect(categoriesOf(products)).toEqual([
      { name: 'Drinks', count: 3 },
      { name: 'Dairy', count: 1 }
    ]);
  });

  it('splits the recipient out of a stored shipping address', () => {
    expect(splitAddress('42 Test Lane, Hyderabad - 500081 (Recipient: Asha Rao)')).toEqual({
      address: '42 Test Lane, Hyderabad - 500081',
      recipient: 'Asha Rao'
    });
    expect(splitAddress('Plain address')).toEqual({ address: 'Plain address' });
  });

  it('titles orders by their first item', () => {
    const order = { id: 7, orderItems: [{ productName: 'Milk', quantity: 1 }, { productName: 'Tea', quantity: 2 }] } as Order;
    expect(orderTitle(order)).toBe('Milk and 1 more');
    expect(orderTitle({ id: 8, orderItems: [] } as unknown as Order)).toBe('Order #8');
  });

  it('maps statuses to badge tones', () => {
    expect(statusTone('DELIVERED')).toBe('success');
    expect(statusTone('PAID')).toBe('success');
    expect(statusTone('PENDING')).toBe('warning');
    expect(statusTone('CANCELLED')).toBe('danger');
    expect(statusTone('SHIPPED')).toBe('info');
  });
});
