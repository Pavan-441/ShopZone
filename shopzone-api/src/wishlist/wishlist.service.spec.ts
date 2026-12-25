import { NotFoundException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import { WishlistService } from './wishlist.service';

describe('WishlistService', () => {
  const findManyMock = jest.fn();
  const findFirstProductMock = jest.fn();
  const upsertMock = jest.fn();
  const deleteManyMock = jest.fn();

  const prisma = {
    wishlistItem: {
      findMany: findManyMock,
      upsert: upsertMock,
      deleteMany: deleteManyMock,
    },
    product: {
      findFirst: findFirstProductMock,
    },
  } as any;

  let service: WishlistService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new WishlistService(prisma);
  });

  it('returns active products, with the wholesale price only for B2B buyers', async () => {
    const item = {
      id: BigInt(1),
      name: 'Active Item',
      active: true,
      enabled: true,
      showOnline: true,
      wholesalePrice: 80,
      minB2bQty: 5,
      reorderLevel: 7,
      preferredSupplierId: BigInt(2),
    };
    findManyMock.mockResolvedValue([
      { product: item },
      { product: { id: BigInt(2), name: 'Inactive Item', active: false, enabled: true, showOnline: true } },
      { product: { id: BigInt(3), name: 'Counter-only Item', active: true, enabled: true, showOnline: false } },
      { product: { id: BigInt(4), name: 'Switched-off Item', active: true, enabled: false, showOnline: true } },
    ]);

    const shown = { id: BigInt(1), name: 'Active Item', active: true, enabled: true, showOnline: true };
    expect(await service.getWishlist(7, Role.CUSTOMER)).toEqual([{ ...shown, wholesalePrice: null, minB2bQty: 1 }]);
    expect(await service.getWishlist(7, Role.B2B_BUYER)).toEqual([{ ...shown, wholesalePrice: 80, minB2bQty: 5 }]);
    expect(findManyMock).toHaveBeenCalledWith({
      where: { userId: BigInt(7) },
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('throws NotFoundException when adding missing/inactive product', async () => {
    findFirstProductMock.mockResolvedValue(null);
    await expect(service.addProduct(7, 99)).rejects.toThrow(NotFoundException);
    expect(findFirstProductMock).toHaveBeenCalledWith({
      where: { id: BigInt(99), active: true, enabled: true, showOnline: true },
    });
  });

  it('upserts wishlist item when product is active', async () => {
    findFirstProductMock.mockResolvedValue({ id: BigInt(5), active: true });
    upsertMock.mockResolvedValue({ id: BigInt(1) });

    const res = await service.addProduct(7, 5);
    expect(res).toEqual({ wishlisted: true, productId: 5 });
    expect(upsertMock).toHaveBeenCalledWith({
      where: { userId_productId: { userId: BigInt(7), productId: BigInt(5) } },
      create: { userId: BigInt(7), productId: BigInt(5) },
      update: {},
    });
  });

  it('deletes wishlist item idempotently', async () => {
    deleteManyMock.mockResolvedValue({ count: 1 });
    const res = await service.removeProduct(7, 5);
    expect(res).toEqual({ wishlisted: false, productId: 5 });
    expect(deleteManyMock).toHaveBeenCalledWith({
      where: { userId: BigInt(7), productId: BigInt(5) },
    });
  });
});
