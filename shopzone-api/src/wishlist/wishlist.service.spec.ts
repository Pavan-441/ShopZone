import { NotFoundException } from '@nestjs/common';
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

  it('returns active products from user wishlist', async () => {
    findManyMock.mockResolvedValue([
      { product: { id: BigInt(1), name: 'Active Item', active: true } },
      { product: { id: BigInt(2), name: 'Inactive Item', active: false } },
    ]);

    const res = await service.getWishlist(7);
    expect(res).toEqual([{ id: BigInt(1), name: 'Active Item', active: true }]);
    expect(findManyMock).toHaveBeenCalledWith({
      where: { userId: BigInt(7) },
      include: { product: true },
      orderBy: { createdAt: 'desc' },
    });
  });

  it('throws NotFoundException when adding missing/inactive product', async () => {
    findFirstProductMock.mockResolvedValue(null);
    await expect(service.addProduct(7, 99)).rejects.toThrow(NotFoundException);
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
