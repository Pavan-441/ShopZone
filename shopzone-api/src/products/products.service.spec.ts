import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import { priceViewer, scopeFor } from './product-view';
import { ProductsService } from './products.service';

describe('ProductsService', () => {
  const owner = {
    id: 4,
    email: 'o@test.com',
    name: 'Owner',
    role: Role.ADMIN,
    storeId: 1,
  };
  const product = {
    id: 5n,
    storeId: 1n,
    name: 'Sugar 1kg',
    active: true,
    enabled: true,
    showOnline: true,
  };

  function makeService(row: Partial<typeof product> | null = {}) {
    const found = row && { ...product, ...row };
    const prisma = {
      product: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue(found),
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: object }) =>
            Promise.resolve({ id: 5n, ...data }),
          ),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const inventory = {
      getAvailableStockMap: jest.fn().mockResolvedValue(new Map()),
      getAvailableStock: jest.fn().mockResolvedValue(0),
    };
    const audit = { log: jest.fn().mockResolvedValue({}) };
    return {
      service: new ProductsService(
        prisma as never,
        inventory as never,
        audit as never,
      ),
      prisma,
      audit,
    };
  }

  describe('which products a request sees', () => {
    it('gives customers only what is sold online, and staff what is in use', () => {
      expect(scopeFor(priceViewer(undefined))).toBe('online');
      expect(scopeFor(priceViewer(Role.CUSTOMER))).toBe('online');
      expect(scopeFor(priceViewer(Role.B2B_BUYER))).toBe('online');
      expect(scopeFor(priceViewer(Role.CASHIER))).toBe('in-use');
      // An owner signed in to the storefront sees the shop as customers do.
      expect(scopeFor(priceViewer(Role.ADMIN), { channel: 'online' })).toBe(
        'online',
      );
    });

    it('shows switched-off products to staff who ask for them, never to customers', () => {
      const include = 'switched-off';
      expect(scopeFor(priceViewer(Role.CASHIER), { include })).toBe('all');
      expect(scopeFor(priceViewer(undefined), { include })).toBe('online');
      expect(scopeFor(priceViewer(Role.B2B_BUYER), { include })).toBe('online');
      expect(
        scopeFor(priceViewer(Role.ADMIN), { channel: 'online', include }),
      ).toBe('online');
    });

    it.each([
      ['online', { active: true, enabled: true, showOnline: true }],
      ['in-use', { active: true, enabled: true }],
      ['all', { active: true }],
    ] as const)('looks up "%s" products', async (scope, where) => {
      const { service, prisma } = makeService();
      await service.findAll(1, scope);
      expect(prisma.product.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { ...where, storeId: 1n } }),
      );
      await expect(service.findOne(5, scope)).rejects.toThrow(
        NotFoundException,
      );
      expect(prisma.product.findFirst).toHaveBeenCalledWith({
        where: { id: 5, ...where },
      });
    });
  });

  describe.each(['enabled', 'showOnline'] as const)(
    'the "%s" switch',
    (name) => {
      it('changes only that, and records who did it', async () => {
        const { service, prisma, audit } = makeService();
        expect(await service.setSwitch(5, name, false, owner)).toEqual({
          id: 5,
          [name]: false,
        });
        expect(prisma.product.update).toHaveBeenCalledWith({
          where: { id: 5 },
          data: { [name]: false },
        });
        expect(audit.log).toHaveBeenCalledWith(
          expect.objectContaining({
            actorId: 4,
            before: { name: 'Sugar 1kg', [name]: true },
            after: { name: 'Sugar 1kg', [name]: false },
          }),
        );
      });

      it('does nothing when it is already in that position', async () => {
        const { service, prisma, audit } = makeService();
        await service.setSwitch(5, name, true, owner);
        expect(prisma.product.update).not.toHaveBeenCalled();
        expect(audit.log).not.toHaveBeenCalled();
      });

      it('refuses a missing or deleted product, and one of another store', async () => {
        const flip = (row: Partial<typeof product> | null) =>
          makeService(row).service.setSwitch(5, name, false, owner);
        await expect(flip(null)).rejects.toThrow(NotFoundException);
        await expect(flip({ active: false })).rejects.toThrow(
          NotFoundException,
        );
        await expect(flip({ storeId: 2n })).rejects.toThrow(ForbiddenException);
      });
    },
  );

  it('clears the MRP or the wholesale price when told there is none, and keeps them when not told anything', async () => {
    const { service, prisma } = makeService();
    const savedBy = async (dto: { mrp?: null; wholesalePrice?: null }) => {
      await service.update(5, { name: 'Sugar 1kg', price: 45, ...dto }, owner);
      return (prisma.product.update.mock.calls as Array<[{ data: object }]>).at(
        -1,
      )![0].data;
    };
    expect(await savedBy({ mrp: null, wholesalePrice: null })).toMatchObject({
      mrp: null,
      wholesalePrice: null,
    });
    const untouched = await savedBy({});
    expect(untouched).not.toHaveProperty('mrp');
    expect(untouched).not.toHaveProperty('wholesalePrice');
  });

  it.each([
    ['holds the GST', true, 100],
    ['has GST extra', false, 118],
  ])(
    'takes the MRP from the price when none is given and the price %s',
    async (_price, taxInclusive, mrp) => {
      const { service, prisma } = makeService();
      await service.create({
        name: 'Soap',
        price: 100,
        gstRate: 18,
        taxInclusive,
        sku: 'S1',
      });
      expect(prisma.product.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ price: 100, mrp }),
      });
    },
  );
});
