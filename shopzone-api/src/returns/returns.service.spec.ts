import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import { runInStore } from '../common/store-context';
import { ReturnsService } from './returns.service';

describe('ReturnsService', () => {
  const customer = { id: 5, email: 'c@test.com', name: 'Customer', role: Role.CUSTOMER };

  const makeService = () => {
    let balance = 500;
    const prisma: any = {
      order: { findUniqueOrThrow: jest.fn() },
      returnRequest: {
        create: jest.fn(async ({ data }: any) => data),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 7n }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      returnItem: { updateMany: jest.fn() },
      product: { findMany: jest.fn().mockResolvedValue([{ id: 2n, name: 'Rice' }]) },
      productBatch: { findUnique: jest.fn().mockResolvedValue({ availableQty: 5 }) },
      stockMovement: { create: jest.fn() },
      user: {
        updateMany: jest.fn(async ({ data }: any) => {
          balance += data.currentBalance.increment;
          return { count: 1 };
        }),
        findUniqueOrThrow: jest.fn(async () => ({ currentBalance: balance })),
      },
      partyLedger: { create: jest.fn() },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
      // Row lock and document counter (see common/document-numbers): the row exists and hands out number 1.
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ id: 10n, last_number: 1 }]),
    };
    const inventory: any = { moveStock: jest.fn(), allocateFefo: jest.fn() };
    return { service: new ReturnsService(prisma, inventory), prisma, inventory };
  };

  const order = (over: Record<string, unknown> = {}) => ({
    id: 10n,
    storeId: 1n,
    userId: 5n,
    orderStatus: 'DELIVERED',
    paymentMethod: 'COD',
    returnRequests: [],
    orderItems: [
      {
        productId: 2n,
        productName: 'Rice',
        quantity: 2,
        subtotal: 300,
        batchAllocations: [{ batchId: 44n, quantity: 2, unitCost: 100 }],
      },
    ],
    ...over,
  });

  const request = (over: Record<string, unknown> = {}) => ({
    id: 7n,
    storeId: 1n,
    returnNumber: 'RMA-2026-00001',
    userId: 5n,
    status: 'REQUESTED',
    resolution: 'REFUND_ORIGINAL',
    refundStatus: 'NONE',
    refundAmount: 200,
    order: { paymentMethod: 'COD' },
    items: [{ id: 11n, productId: 2n, batchId: 44n, qty: 2, condition: 'SEALED_RESELLABLE', refundLineAmount: 200 }],
    ...over,
  });

  const ask = (service: ReturnsService, over: Record<string, unknown> = {}) =>
    runInStore(1, () =>
      service.createForOrder(10, customer, { reason: 'Damaged', items: [{ productId: 2, qty: 1 }], ...over }),
    );

  it('rejects return creation when order is not DELIVERED', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUniqueOrThrow.mockResolvedValue(order({ orderStatus: 'PROCESSING' }));
    await expect(ask(service)).rejects.toThrow(BadRequestException);
  });

  it('rejects return creation for another user order', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUniqueOrThrow.mockResolvedValue(order({ userId: 99n }));
    await expect(ask(service)).rejects.toThrow(ForbiddenException);
  });

  it('creates a refund to the original payment and finds the batch from the order', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUniqueOrThrow.mockResolvedValue(order());
    const created = await ask(service);
    expect(created.returnNumber).toMatch(/^RMA-\d{4}-00001$/);
    expect(created.resolution).toBe('REFUND_ORIGINAL');
    expect(created.refundAmount).toBe(150);
    // The mocked `create` hands back its own input, so the nested-write shape is what comes back.
    const nested = created as unknown as { items: { create: Array<{ batchId: bigint }> } };
    expect(nested.items.create[0].batchId).toBe(44n);
  });

  it('never credits an online order to khata, unless it was itself put on khata', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUniqueOrThrow.mockResolvedValue(order());
    await expect(ask(service, { resolution: 'REFUND_KHATA' })).rejects.toThrow('not credited to khata');
    prisma.order.findUniqueOrThrow.mockResolvedValue(order({ paymentMethod: 'KHATA' }));
    expect((await ask(service)).resolution).toBe('REFUND_KHATA');
  });

  it('counts units already in another return as no longer returnable', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUniqueOrThrow.mockResolvedValue(
      order({ returnRequests: [{ items: [{ productId: 2n, batchId: 44n, qty: 1, refundLineAmount: 150 }] }] }),
    );
    await expect(ask(service, { items: [{ productId: 2, qty: 2 }] })).rejects.toThrow('1 of 2');
  });

  it('approving sealed goods restocks them, issues a credit note and leaves the refund to be paid', async () => {
    const { service, prisma, inventory } = makeService();
    prisma.returnRequest.findUnique.mockResolvedValue(request());
    await service.review(7, 1, { status: 'APPROVED' });

    expect(inventory.moveStock).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ batchId: 44n, qtyDelta: 2, movementType: 'CUSTOMER_RETURN' }),
    );
    expect(prisma.returnRequest.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 7n, status: 'REQUESTED' },
      data: expect.objectContaining({ status: 'APPROVED', refundStatus: 'PENDING' }),
    });
    expect(prisma.returnRequest.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: 7n },
      data: { creditNoteNo: expect.stringMatching(/^CN\/\d{2}-\d{2}\/00001$/) },
    });
    expect(prisma.partyLedger.create).not.toHaveBeenCalled();
  });

  it('approving a return of an old khata order credits the customer khata', async () => {
    const { service, prisma } = makeService();
    prisma.returnRequest.findUnique.mockResolvedValue(
      request({ resolution: 'REFUND_KHATA', order: { paymentMethod: 'KHATA' } }),
    );
    await service.review(7, 1, { status: 'APPROVED' });
    expect(prisma.partyLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        partyType: 'CUSTOMER',
        entryType: 'CREDIT',
        amount: 200,
        balanceAfter: 300,
        referenceType: 'RETURN_CREDIT_NOTE',
      }),
    });
  });

  it('replacing a DAMAGED item writes it off without restocking and sends new stock', async () => {
    const { service, prisma, inventory } = makeService();
    prisma.returnRequest.findUnique.mockResolvedValue(request({ resolution: 'REPLACEMENT' }));
    await service.review(7, 1, { status: 'COMPLETED', items: [{ id: 11, condition: 'DAMAGED' }] });

    expect(inventory.moveStock).not.toHaveBeenCalled();
    expect(prisma.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ movementType: 'DAMAGE_EXPIRED_WRITEOFF', qtyDelta: 0, balanceAfter: 5 }),
    });
    expect(inventory.allocateFefo.mock.calls[0][1]).toEqual([{ productId: 2, productName: 'Rice', quantity: 2 }]);
  });

  it('rejects reviewing an already reviewed return, also when another review wins the race', async () => {
    const { service, prisma, inventory } = makeService();
    prisma.returnRequest.findUnique.mockResolvedValue(request({ status: 'APPROVED' }));
    await expect(service.review(7, 1, { status: 'REJECTED' })).rejects.toThrow(ConflictException);

    prisma.returnRequest.findUnique.mockResolvedValue(request());
    prisma.returnRequest.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.review(7, 1, { status: 'APPROVED' })).rejects.toThrow(ConflictException);
    expect(inventory.moveStock).not.toHaveBeenCalled();
  });
});
