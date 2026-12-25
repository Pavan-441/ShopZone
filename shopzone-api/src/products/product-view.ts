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
