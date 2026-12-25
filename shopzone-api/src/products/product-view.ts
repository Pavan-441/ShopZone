import { Role } from '../common/enums/role.enum';

/** Who is asking, as far as prices are concerned. */
export type PriceViewer = 'staff' | 'b2b' | 'public';

export function priceViewer(role: Role | undefined): PriceViewer {
  switch (role) {
    case Role.ADMIN:
    case Role.MANAGER:
    case Role.CASHIER:
    case Role.WAREHOUSE:
      return 'staff';
    case Role.B2B_BUYER:
      return 'b2b';
    default:
      return 'public';
  }
}

/**
 * Which products a reply holds. `online`: what the storefront sells. `in-use`: what staff screens offer to sell, buy or
 * count. `all`: the switched-off ones too, for the Products screen and for opening old bills and orders. A deleted product
 * is in none of them.
 */
export type ProductScope = 'online' | 'in-use' | 'all';

/** The database filter for a scope. */
export const productsIn = (scope: ProductScope) => ({
  active: true,
  ...(scope === 'all' ? {} : { enabled: true }),
  ...(scope === 'online' ? { showOnline: true } : {}),
});

/** The same rule as `productsIn('online')`, for a product that is already loaded. */
export const isSoldOnline = (product: {
  readonly active: boolean;
  readonly enabled: boolean;
  readonly showOnline: boolean;
}): boolean => product.active && product.enabled && product.showOnline;

/**
 * What this request may see. The storefront sends `channel=online`, because a staff account can sign in there too and must
 * see the shop as customers do. Staff screens get the products in use, and with `include=switched-off` the others as well.
 */
export function scopeFor(
  viewer: PriceViewer,
  query: { readonly channel?: string; readonly include?: string } = {},
): ProductScope {
  if (viewer !== 'staff' || query.channel === 'online') return 'online';
  return query.include === 'switched-off' ? 'all' : 'in-use';
}

/** What a customer is told when a product in their cart has been taken off the online store. */
export const notSoldOnline = (names: readonly string[]): string =>
  `${names.join(', ')} ${names.length === 1 ? 'is' : 'are'} no longer available online. Remove ${names.length === 1 ? 'it' : 'them'} from your cart to continue.`;

/**
 * A product as this viewer may see it. Staff see everything. Buying details (reorder level, preferred supplier) are never
 * shown outside the shop, and the wholesale price only to B2B buyers. Use it on every reply that contains a product.
 */
export function productFor<
  T extends {
    wholesalePrice: number | null;
    minB2bQty: number;
    reorderLevel: number;
    preferredSupplierId: bigint | null;
  },
>(product: T, viewer: PriceViewer) {
  if (viewer === 'staff') return product;
  /* eslint-disable @typescript-eslint/no-unused-vars -- taken out of the reply on purpose */
  const {
    reorderLevel: _reorderLevel,
    preferredSupplierId: _supplier,
    ...shown
  } = product;
  /* eslint-enable @typescript-eslint/no-unused-vars */
  return viewer === 'b2b'
    ? shown
    : { ...shown, wholesalePrice: null, minB2bQty: 1 };
}
