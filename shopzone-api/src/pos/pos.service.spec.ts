import { BadRequestException, ConflictException } from '@nestjs/common';
import { GstCalculatorService } from '../tax/gst-calculator.service';
import { runInStore } from '../common/store-context';
import { PosBillLinesService } from './pos-bill-lines.service';
import { PosBillMoneyService } from './pos-bill-money.service';
import { PosCustomersService } from './pos-customers.service';
import { PosPricingService } from './pos-pricing.service';
import { PosShiftsService } from './pos-shifts.service';
import { PosService } from './pos.service';

describe('PosService', () => {
  const makeService = () => {
    const prisma: any = {
      posShift: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn(),
      },
      posPayment: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn(),
        updateMany: jest.fn(),
      },
      posBillItem: { create: jest.fn().mockResolvedValue({ id: 500n }) },
      posBillItemAllocation: { createMany: jest.fn() },
      partyLedger: { findMany: jest.fn().mockResolvedValue([]) },
      posBill: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 88n, billNumber: 'HOLD-ABC', status: 'HELD' }),
        update: jest.fn(),
      },
      product: {
        findMany: jest.fn(),
      },
      user: {
        findMany: jest.fn(),
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      // Document counter (see common/document-numbers): the row exists and hands out number 1.
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ last_number: 1 }]),
    };

    const inventoryService: any = {
      allocateFefo: jest.fn().mockResolvedValue(new Map()),
      moveStock: jest.fn(),
      getAvailableStockMap: jest.fn().mockResolvedValue(new Map()),
    };

    const settingsService: any = {
      get: jest.fn().mockResolvedValue({ id: 1n, stateCode: '36', posPrefix: 'POS' }),
    };

    const promosService: any = {
      validateCoupon: jest.fn(),
      lineOffers: jest.fn(async (lines: unknown[]) => lines.map(() => ({ discount: 0, label: null }))),
    };
    const audit: any = { log: jest.fn() };

    const customers = new PosCustomersService(prisma);
    const pricing = new PosPricingService(prisma, inventoryService, new GstCalculatorService(), settingsService, promosService);
    const service = new PosService(
      prisma,
      customers,
      pricing,
      new PosBillLinesService(inventoryService),
      new PosBillMoneyService(),
      promosService,
      audit,
    );

    return { service, pricing, shifts: new PosShiftsService(prisma), customers, prisma, inventoryService, promosService, audit };
  };

  it('rejects opening a second shift when one is already OPEN', async () => {
    const { shifts, prisma } = makeService();
    prisma.posShift.findFirst.mockResolvedValue({ id: 1n, status: 'OPEN' });

    await expect(shifts.openShift(10, { openingCash: 1000 })).rejects.toThrow(ConflictException);
  });

  it('expects opening cash, cash sales and khata collected in cash when closing a shift', async () => {
    const { shifts, prisma } = makeService();
    prisma.posShift.findUnique.mockResolvedValue({
      id: 1n,
      cashierId: 10n,
      openingCash: 1000,
      status: 'OPEN',
      notes: null,
    });
    prisma.posPayment.findMany.mockResolvedValue([{ amount: 550 }, { amount: 250 }]);
    prisma.partyLedger.findMany.mockResolvedValue([{ amount: 100 }]);

    await shifts.closeShift(1, 10, { actualCash: 1850 });
    expect(prisma.posShift.updateMany).toHaveBeenCalledWith({
      where: { id: 1n, status: 'OPEN' },
      data: expect.objectContaining({
        status: 'CLOSED',
        expectedCash: 1900,
        actualCash: 1850,
        variance: -50,
      }),
    });
  });

  it('refuses to close a shift that another request has just closed', async () => {
    const { shifts, prisma } = makeService();
    prisma.posShift.findUnique.mockResolvedValue({ id: 1n, cashierId: 10n, openingCash: 0, status: 'OPEN' });
    prisma.posShift.updateMany.mockResolvedValue({ count: 0 });
    await expect(shifts.closeShift(1, 10, { actualCash: 0 })).rejects.toThrow(ConflictException);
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

  it('charges MRP, not the selling price, on a walk-in sale with no rate sent', async () => {
    const { service, prisma } = makeService();
    prisma.posShift.findFirst.mockResolvedValue({ id: 1n, status: 'OPEN' });
    prisma.product.findMany.mockResolvedValue([
      { id: 5n, name: 'Coffee', price: 200, mrp: 220, gstRate: 5, taxInclusive: true, active: true },
    ]);

    // 2 x selling price (400) is not enough: a walk-in pays 2 x MRP = 440.
    await expect(
      service.createBill(10, {
        items: [{ productId: 5, qty: 2 }],
        payments: [{ method: 'CASH', amount: 400 }],
      }),
    ).rejects.toThrow(/440/);
  });

  describe('a product whose own price is "GST extra" (500 + 12%, MRP 590)', () => {
    const ghee = {
      id: 5n,
      name: 'Ghee',
      price: 500,
      mrp: 590,
      gstRate: 12,
      taxInclusive: false,
      conversionFactor: 1,
      active: true,
    };
    const quoteFor = async (items: Array<{ qty: number; unitPrice?: number }>, customerId?: number) => {
      const { pricing, prisma } = makeService();
      prisma.product.findMany.mockResolvedValue([ghee]);
      return pricing.quote({ customerId, items: items.map((i) => ({ productId: 5, ...i })) });
    };

    it('costs a walk-in customer exactly the MRP, with the GST taken out of it', async () => {
      for (const unitPrice of [undefined, 590]) {
        const quote = await quoteFor([{ qty: 1, unitPrice }]);
        expect(quote.totalAmount).toBe(590);
        expect(quote.subtotal).toBe(526.79);
        expect(quote.cgstAmount + quote.sgstAmount).toBeCloseTo(63.21, 2);
      }
    });

    it('costs a walk-in customer the lower rate the cashier typed, and nothing on top', async () => {
      expect((await quoteFor([{ qty: 2, unitPrice: 550 }])).totalAmount).toBe(1100);
    });

    it('still adds the GST for a saved customer, who pays the selling price', async () => {
      const quote = await quoteFor([{ qty: 1 }], 7);
      expect(quote.subtotal).toBe(500);
      expect(quote.totalAmount).toBe(560);
    });
  });

  it('offers only products in use at the counter, but still prices a switched-off one that is on a bill', async () => {
    const { pricing, prisma } = makeService();
    prisma.product.findMany.mockResolvedValue([]);
    await pricing.lookupProduct('coffee');
    expect(prisma.product.findMany.mock.calls[0][0].where).toMatchObject({ active: true, enabled: true });

    prisma.product.findMany.mockResolvedValue([
      { id: 5n, name: 'Coffee', price: 200, mrp: 220, gstRate: 5, taxInclusive: true, active: true, enabled: false },
    ]);
    expect((await pricing.quote({ items: [{ productId: 5, qty: 1 }] })).totalAmount).toBe(220);
    expect(prisma.product.findMany.mock.calls[1][0].where).not.toHaveProperty('enabled');
  });

  it('finds the customer of a bill by id, and never a staff account', async () => {
    const { customers, prisma } = makeService();
    prisma.user.findFirst.mockResolvedValueOnce({ id: 41n, name: 'Ramesh', role: 'B2B_BUYER' });
    expect(await customers.getCustomer(41, 1)).toMatchObject({ id: 41, role: 'B2B_BUYER' });
    expect(prisma.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 41n, storeId: 1n, role: { in: ['CUSTOMER', 'B2B_BUYER'] } } }),
    );
    await expect(customers.getCustomer(1, 1)).rejects.toThrow(/Customer #1 not found/);
  });

  /** A completed walk-in bill: 4 units from two batches, 200 paid in cash. */
  const completedBill = {
    id: 9n,
    billNumber: 'POS/26-27/00001',
    status: 'COMPLETED',
    notes: null,
    couponCode: null,
    customerId: null,
    totalAmount: 200,
    paidAmount: 200,
    dueAmount: 0,
    placeOfSupplyStateCode: '36',
    shiftId: 1n,
    shift: { status: 'OPEN' },
    payments: [{ method: 'CASH', amount: 200 }],
    items: [
      {
        id: 70n,
        productId: 5n,
        productName: 'Coffee',
        batchId: 3n,
        qty: 4,
        unitCost: 30,
        discountAmount: 0,
        manualDiscount: 0,
        taxableAmount: 200,
        taxAmount: 0,
        lineTotal: 200,
        allocations: [
          { batchId: 3n, quantity: 1, unitCost: 30 },
          { batchId: 4n, quantity: 3, unitCost: 30 },
        ],
      },
    ],
  };

  it('voiding a completed bill refills each batch, gives the cash back and is audited', async () => {
    const { service, prisma, inventoryService, audit } = makeService();
    prisma.posBill.findUniqueOrThrow.mockResolvedValue(completedBill);
    prisma.posBill.update.mockResolvedValue({ id: 9n, status: 'VOIDED' });

    const res = await runInStore(1, () => service.voidBill(9, 10, 'Wrong scan'));
    expect(res.status).toBe('VOIDED');
    expect(inventoryService.moveStock.mock.calls.map(([, move]: any) => [move.batchId, move.qtyDelta])).toEqual([
      [3n, 1],
      [4n, 3],
    ]);
    expect(prisma.posPayment.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ method: 'CASH', amount: -200, shiftId: 1n })],
    });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'POS_BILL_VOID', actorId: 10 }));
  });

  it('refuses to void a bill twice', async () => {
    const { service, prisma, inventoryService } = makeService();
    prisma.posBill.findUniqueOrThrow.mockResolvedValue({ ...completedBill, status: 'VOIDED' });
    await expect(runInStore(1, () => service.voidBill(9, 10))).rejects.toThrow(ConflictException);
    expect(inventoryService.moveStock).not.toHaveBeenCalled();
  });

  it('an exchange refunds the returned units, refills the last batch first and is audited', async () => {
    const { service, prisma, inventoryService, audit } = makeService();
    prisma.posBill.findUnique = jest.fn().mockResolvedValue(completedBill);
    prisma.posBill.findUniqueOrThrow.mockResolvedValue(completedBill);
    prisma.product.findMany.mockResolvedValue([]);
    prisma.posBillItem.updateMany = jest.fn();
    prisma.posBillItem.findMany = jest
      .fn()
      .mockResolvedValue([
        { qty: 3, unitCost: 30, discountAmount: 0, taxableAmount: 150, taxAmount: 0, lineTotal: 150 },
      ]);
    prisma.posBillItemAllocation.deleteMany = jest.fn();
    prisma.posBill.update.mockImplementation(async ({ data }: any) => ({ ...completedBill, ...data }));

    const res = await runInStore(1, () =>
      service.exchangeBill(9, 10, { returnItems: [{ productId: 5, qty: 1 }], refundMethod: 'CASH' }),
    );
    expect(res).toMatchObject({ returnCredit: 50, newItemsTotal: 0, netDifference: -50 });
    expect(res.bill).toMatchObject({ status: 'COMPLETED', totalAmount: 150, totalCost: 90 });
    expect(inventoryService.moveStock).toHaveBeenCalledTimes(1);
    expect(inventoryService.moveStock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ batchId: 4n, qtyDelta: 1, movementType: 'EXCHANGE_RETURN_IN' }),
    );
    expect(prisma.posPayment.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ method: 'CASH', amount: -50 })],
    });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'POS_BILL_EXCHANGE' }));
  });

  it('requires GSTIN when creating a wholesale POS shop profile', async () => {
    const { customers } = makeService();
    await expect(
      customers.createCustomer({
        name: 'Ramesh',
        businessName: 'Sri Sai Wholesale',
        phone: '9849012345',
        isWholesale: true,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a small kirana/customer profile with optional email and optional GSTIN', async () => {
    const { customers, prisma } = makeService();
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
      currentBalance: 0,
    });

    const res = await customers.createCustomer({
      name: 'Suresh',
      businessName: 'Suresh Kirana',
      phone: '9849099999',
      address: 'Main Road, Hyderabad',
      isWholesale: false,
    });
    expect(res.id).toBe(30);
    expect(res.role).toBe('CUSTOMER');
    expect(res.currentBalance).toBe(0);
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
    prisma.posBill.create.mockResolvedValue({ id: 88n, billNumber: 'HOLD-ABC', status: 'HELD' });
    prisma.posBill.findUniqueOrThrow.mockResolvedValue({ shiftId: 1n });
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
    expect(prisma.posBill.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'COMPLETED', billNumber: expect.stringMatching(/^POS\/\d{2}-\d{2}\/00001$/) }),
      }),
    );
  });

  it('holding a bill moves no stock or money and takes no invoice number', async () => {
    const { service, prisma, inventoryService } = makeService();
    prisma.posShift.findFirst.mockResolvedValue({ id: 1n, status: 'OPEN' });
    prisma.product.findMany.mockResolvedValue([
      { id: 5n, name: 'Coffee', price: 200, gstRate: 5, taxInclusive: true, active: true },
    ]);
    prisma.posBill.create.mockResolvedValue({ id: 89n, billNumber: 'HOLD-ABC', status: 'HELD' });
    await service.createBill(10, { hold: true, items: [{ productId: 5, qty: 1 }] });
    expect(prisma.posBill.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'HELD', billNumber: 'HOLD-ABC' }) }),
    );
    expect(inventoryService.allocateFefo).not.toHaveBeenCalled();
    expect(prisma.posPayment.createMany).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
