import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { InventoryService } from './inventory.service';

describe('InventoryService (FEFO & Restoration)', () => {
  it('allocates across batches in FEFO order and computes weighted cost snapshot', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        { id: 10n, batch_number: 'B1-SOON', purchase_rate: 30, available_qty: 3 },
        { id: 11n, batch_number: 'B2-LATER', purchase_rate: 35, available_qty: 5 },
      ]),
      productBatch: { update: jest.fn().mockResolvedValue({}) },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
    } as unknown as Prisma.TransactionClient;

    const service = new InventoryService({} as PrismaService);
    const result = await service.allocateFefo(
      tx,
      [{ productId: 1, productName: 'Thums Up', quantity: 5 }],
      99n,
      7,
    );

    const alloc = result.get(1)!;
    expect(alloc.allocations).toEqual([
      { batchId: 10n, quantity: 3, unitCost: 30 },
      { batchId: 11n, quantity: 2, unitCost: 35 },
    ]);
    // (3*30 + 2*35) / 5 = 160 / 5 = 32
    expect(alloc.costPriceSnapshot).toBe(32);
    expect(tx.productBatch.update).toHaveBeenCalledWith({
      where: { id: 10n },
      data: { availableQty: 0, status: 'DEPLETED' },
    });
    expect(tx.productBatch.update).toHaveBeenCalledWith({
      where: { id: 11n },
      data: { availableQty: 3, status: 'ACTIVE' },
    });
  });

  it('throws 409 Conflict when available stock is insufficient', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([
        { id: 10n, batch_number: 'B1', purchase_rate: 30, available_qty: 2 },
      ]),
    } as unknown as Prisma.TransactionClient;

    const service = new InventoryService({} as PrismaService);
    await expect(
      service.allocateFefo(tx, [{ productId: 1, productName: 'Milk', quantity: 5 }], 99n),
    ).rejects.toThrow(ConflictException);
  });

  it('restores depleted batch back to ACTIVE on order cancellation', async () => {
    const tx = {
      orderItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            productId: 1n,
            batchAllocations: [{ batchId: 10n, quantity: 3 }],
          },
        ]),
      },
      productBatch: {
        findUnique: jest.fn().mockResolvedValue({ id: 10n, availableQty: 0, status: 'DEPLETED' }),
        update: jest.fn().mockResolvedValue({}),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
    } as unknown as Prisma.TransactionClient;

    const service = new InventoryService({} as PrismaService);
    await service.restoreOrderStock(tx, 99n, 1);

    expect(tx.productBatch.update).toHaveBeenCalledWith({
      where: { id: 10n },
      data: { availableQty: 3, status: 'ACTIVE' },
    });
  });
});
