import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { Role } from '../common/enums/role.enum';
import { ReturnsService } from './returns.service';

describe('ReturnsService', () => {
  const makeService = () => {
    const prisma: any = {
      order: {
        findUnique: jest.fn(),
      },
      returnRequest: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        findMany: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      returnItem: {
        update: jest.fn(),
      },
      productBatch: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      stockMovement: {
        create: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      partyLedger: {
        create: jest.fn(),
      },
      $transaction: jest.fn(async (cb: any) => cb(prisma)),
    };

    const service = new ReturnsService(prisma);
    return { service, prisma };
  };

  it('rejects return creation when order is not DELIVERED', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUnique.mockResolvedValue({
      id: 10n,
      userId: 5n,
      orderStatus: 'PROCESSING',
      orderItems: [],
    });

    await expect(
      service.createForOrder(
        10,
        { id: 5, email: 'c@test.com', role: Role.CUSTOMER },
        { reason: 'Damaged', items: [{ productId: 1, qty: 1 }] },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('rejects return creation for another user order', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUnique.mockResolvedValue({
      id: 10n,
      userId: 99n,
      orderStatus: 'DELIVERED',
      orderItems: [],
    });

    await expect(
      service.createForOrder(
        10,
        { id: 5, email: 'c@test.com', role: Role.CUSTOMER },
        { reason: 'Damaged', items: [{ productId: 1, qty: 1 }] },
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('creates return request and auto-resolves batchId from order allocations', async () => {
    const { service, prisma } = makeService();
    prisma.order.findUnique.mockResolvedValue({
      id: 10n,
      userId: 5n,
      orderStatus: 'DELIVERED',
      orderItems: [
        {
          productId: 2n,
          productName: 'Rice',
          quantity: 2,
          subtotal: 300,
          batchAllocations: [{ batchId: 44n }],
        },
      ],
    });
    prisma.returnRequest.create.mockImplementation(async ({ data }: any) => data);

    const created = await service.createForOrder(
      10,
      { id: 5, email: 'c@test.com', role: Role.CUSTOMER },
      { reason: 'Extra item', resolution: 'REFUND_KHATA', items: [{ productId: 2, qty: 1 }] },
    );

    expect(created.returnNumber).toMatch(/^RMA-\d{4}-00001$/);
    expect(created.refundAmount).toBe(150);
    expect(created.items.create[0].batchId).toBe(44n);
  });

  it('approving SEALED_RESELLABLE + REFUND_KHATA restores batch stock and credits customer Khata', async () => {
    const { service, prisma } = makeService();
    prisma.returnRequest.findUnique.mockResolvedValue({
      id: 7n,
      returnNumber: 'RMA-2026-00001',
      userId: 5n,
      status: 'REQUESTED',
      resolution: 'REFUND_KHATA',
      refundAmount: 200,
      creditNoteNo: null,
      items: [
        {
          id: 11n,
          productId: 2n,
          batchId: 44n,
          qty: 2,
          condition: 'SEALED_RESELLABLE',
        },
      ],
    });
    prisma.productBatch.findUnique.mockResolvedValue({ id: 44n, availableQty: 8 });
    prisma.user.findUnique.mockResolvedValue({ id: 5n, currentBalance: 500 });
    prisma.returnRequest.update.mockImplementation(async ({ data }: any) => data);

    const reviewed = await service.review(7, 1, { status: 'APPROVED' });

    expect(prisma.productBatch.update).toHaveBeenCalledWith({
      where: { id: 44n },
      data: { availableQty: 10, status: 'ACTIVE' },
    });
    expect(prisma.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'CUSTOMER_RETURN',
          qtyDelta: 2,
          balanceAfter: 10,
        }),
      }),
    );
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 5n },
      data: { currentBalance: 300 },
    });
    expect(prisma.partyLedger.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          partyType: 'CUSTOMER',
          entryType: 'CREDIT',
          amount: 200,
          balanceAfter: 300,
          referenceType: 'RETURN_CREDIT_NOTE',
        }),
      }),
    );
    expect(reviewed.creditNoteNo).toMatch(/^CN-\d{4}-00001$/);
  });

  it('approving DAMAGED item logs DAMAGE_EXPIRED_WRITEOFF without restoring batch qty', async () => {
    const { service, prisma } = makeService();
    prisma.returnRequest.findUnique.mockResolvedValue({
      id: 8n,
      returnNumber: 'RMA-2026-00002',
      userId: 5n,
      status: 'REQUESTED',
      resolution: 'REPLACEMENT',
      refundAmount: 100,
      creditNoteNo: null,
      items: [
        {
          id: 12n,
          productId: 2n,
          batchId: 44n,
          qty: 1,
          condition: 'SEALED_RESELLABLE',
        },
      ],
    });
    prisma.productBatch.findUnique.mockResolvedValue({ id: 44n, availableQty: 5 });
    prisma.returnRequest.update.mockImplementation(async ({ data }: any) => data);

    await service.review(8, 1, {
      status: 'COMPLETED',
      items: [{ id: 12, condition: 'DAMAGED' }],
    });

    expect(prisma.productBatch.update).not.toHaveBeenCalled();
    expect(prisma.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          movementType: 'DAMAGE_EXPIRED_WRITEOFF',
          qtyDelta: 0,
          balanceAfter: 5,
        }),
      }),
    );
  });

  it('rejects reviewing an already reviewed return request', async () => {
    const { service, prisma } = makeService();
    prisma.returnRequest.findUnique.mockResolvedValue({
      id: 9n,
      status: 'APPROVED',
      items: [],
    });

    await expect(service.review(9, 1, { status: 'REJECTED' })).rejects.toThrow(ConflictException);
  });
});
