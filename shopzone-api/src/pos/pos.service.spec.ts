import { BadRequestException, ConflictException } from '@nestjs/common';
import { GstCalculatorService } from '../tax/gst-calculator.service';
import { PosService } from './pos.service';

describe('PosService', () => {
  const makeService = () => {
    const prisma: any = {
      posShift: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      posBill: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
      },
      product: {
        findMany: jest.fn(),
      },
      productBatch: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      stockMovement: {
        create: jest.fn(),
      },
      user: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const inventoryService: any = {
      allocateFefo: jest.fn(),
      getAvailableStockMap: jest.fn().mockResolvedValue(new Map()),
    };

    const settingsService: any = {
      get: jest.fn().mockResolvedValue({ stateCode: '36', posPrefix: 'POS' }),
    };

    const promosService: any = {
      validateCoupon: jest.fn(),
    };

    const service = new PosService(
      prisma,
      inventoryService,
      new GstCalculatorService(),
      settingsService,
      promosService,
    );

    return { service, prisma, inventoryService };
  };

  it('rejects opening a second shift when one is already OPEN', async () => {
    const { service, prisma } = makeService();
    prisma.posShift.findFirst.mockResolvedValue({ id: 1n, status: 'OPEN' });

    await expect(service.openShift(10, { openingCash: 1000 })).rejects.toThrow(ConflictException);
  });

  it('computes expectedCash and variance accurately when closing shift', async () => {
    const { service, prisma } = makeService();
    prisma.posShift.findUnique.mockResolvedValue({
      id: 1n,
      cashierId: 10n,
      openingCash: 1000,
      status: 'OPEN',
      notes: null,
    });
    prisma.posBill.findMany.mockResolvedValue([
      { payments: [{ amount: 550 }] },
      { payments: [{ amount: 250 }] },
    ]);
    prisma.posShift.update.mockImplementation(async ({ data }: any) => data);

    const closed = await service.closeShift(1, 10, { actualCash: 1750 });
    expect(closed.expectedCash).toBe(1800);
    expect(closed.variance).toBe(-50);
    expect(closed.status).toBe('CLOSED');
  });

  it('rejects completing a bill when paid amount is less than grand total', async () => {
    const { service, prisma } = makeService();
    prisma.posShift.findFirst.mockResolvedValue({ id: 1n, status: 'OPEN' });
    prisma.product.findMany.mockResolvedValue([
      { id: 5n, name: 'Coffee', price: 200, gstRate: 5, taxInclusive: true, active: true },
    ]);

    await expect(
      service.createBill(10, {
        items: [{ productId: 5, qty: 2 }],
        payments: [{ method: 'CASH', amount: 300 }],
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('restores batch stock when voiding a COMPLETED POS bill', async () => {
    const { service, prisma } = makeService();
    prisma.posBill.findUnique.mockResolvedValue({
      id: 9n,
      billNumber: 'POS-2026-00001',
      status: 'COMPLETED',
      notes: null,
      items: [{ productId: 5n, batchId: 3n, qty: 4 }],
    });
    prisma.productBatch.findUnique.mockResolvedValue({ id: 3n, availableQty: 6 });
    prisma.posBill.update.mockResolvedValue({ id: 9n, status: 'VOIDED' });

    const res = await service.voidBill(9, 10, 'Wrong scan');
    expect(res.status).toBe('VOIDED');
    expect(prisma.productBatch.update).toHaveBeenCalledWith({
      where: { id: 3n },
      data: { availableQty: 10, status: 'ACTIVE' },
    });
    expect(prisma.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'ORDER_CANCEL_RESTORE',
          qtyDelta: 4,
          referenceType: 'POS_BILL',
        }),
      }),
    );
  });

  it('requires GSTIN when creating a wholesale POS shop profile', async () => {
    const { service } = makeService();
    await expect(
      service.createCustomer({
        name: 'Ramesh',
        businessName: 'Sri Sai Wholesale',
        phone: '9849012345',
        isWholesale: true,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a small kirana/customer profile with optional email and optional GSTIN', async () => {
    const { service, prisma } = makeService();
    prisma.user.create.mockResolvedValue({
      id: 30n,
      name: 'Suresh',
      businessName: 'Suresh Kirana',
      phone: '9849099999',
      email: null,
      gstin: null,
      address: 'Main Road, Hyderabad',
      stateCode: '36',
      role: 'CUSTOMER',
      creditLimit: 2000,
      currentBalance: 0,
    });

    const res = await service.createCustomer({
      name: 'Suresh',
      businessName: 'Suresh Kirana',
      phone: '9849099999',
      address: 'Main Road, Hyderabad',
      isWholesale: false,
      creditLimit: 2000,
    });
    expect(res.id).toBe(30);
    expect(res.role).toBe('CUSTOMER');
    expect(res.availableCredit).toBe(2000);
  });

  it('allocates base units via FEFO and scales unitPrice when selling in SECONDARY unit mode', async () => {
    const { service, prisma, inventoryService } = makeService();
    prisma.posShift.findFirst.mockResolvedValue({ id: 1n, status: 'OPEN' });
    prisma.product.findMany.mockResolvedValue([
      {
        id: 7n,
        name: 'Soap Bar',
        price: 10,
        unit: 'PCS',
        secondaryUnit: 'BOX',
        conversionFactor: 24,
        gstRate: 0,
        taxInclusive: true,
        mrp: 12,
        hsnCode: '3401',
        active: true,
      },
    ]);
    prisma.posBill.create.mockResolvedValue({ id: 88n, billNumber: 'POS-2026-00088' });
    prisma.posBillItem = { create: jest.fn().mockResolvedValue({}) };
    prisma.posPayment = { create: jest.fn().mockResolvedValue({}) };
    prisma.posBill.findUniqueOrThrow = jest.fn().mockResolvedValue({ id: 88n, totalAmount: 480, items: [] });
    inventoryService.allocateFefo.mockResolvedValue(
      new Map([[7, { costPriceSnapshot: 7, allocations: [{ batchId: 4n, quantity: 48, unitCost: 7 }] }]]),
    );

    await service.createBill(10, {
      items: [{ productId: 7, qty: 2, unitPrice: 240, unitMode: 'SECONDARY' }],
      payments: [{ method: 'CASH', amount: 480 }],
    });

    expect(inventoryService.allocateFefo).toHaveBeenCalledWith(
      expect.anything(),
      [expect.objectContaining({ productId: 7, quantity: 48 })],
      88n,
      10,
      expect.anything(),
    );
    expect(prisma.posBillItem.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          qty: 48,
          unitPrice: 10,
          lineTotal: 480,
        }),
      }),
    );
  });
});
