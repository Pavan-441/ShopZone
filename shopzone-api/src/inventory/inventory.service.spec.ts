import { ConflictException } from '@nestjs/common';
import { runInStore } from '../common/store-context';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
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
    } as unknown as StoreTransaction;

    const service = new InventoryService({} as PrismaService);
    const result = await runInStore(1, () =>
      service.allocateFefo(
        tx,
        [{ productId: 1, productName: 'Thums Up', quantity: 5 }],
        99n,
        7,
      ),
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
    } as unknown as StoreTransaction;

    const service = new InventoryService({} as PrismaService);
    await expect(
      runInStore(1, () =>
        service.allocateFefo(tx, [{ productId: 1, productName: 'Milk', quantity: 5 }], 99n),
      ),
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
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        // Read after the increment, so it already holds the units that came back.
        findUnique: jest.fn().mockResolvedValue({ productId: 1n, availableQty: 3, status: 'DEPLETED' }),
      },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
    } as unknown as StoreTransaction;

    const service = new InventoryService({} as PrismaService);
    await service.restoreOrderStock(tx, 99n, 1);

    expect(tx.productBatch.updateMany).toHaveBeenNthCalledWith(1, {
      where: { id: 10n },
      data: { availableQty: { increment: 3 } },
    });
    expect(tx.productBatch.updateMany).toHaveBeenNthCalledWith(2, {
      where: { id: 10n },
      data: { status: 'ACTIVE' },
    });
    expect(tx.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ movementType: 'ORDER_CANCEL_RESTORE', qtyDelta: 3, balanceAfter: 3 }),
    });
  });

  it('refuses to take more out of a batch than it holds', async () => {
    const tx = {
      productBatch: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findUnique: jest.fn().mockResolvedValue({ productId: 1n, availableQty: 2, status: 'ACTIVE' }),
      },
      stockMovement: { create: jest.fn() },
    } as unknown as StoreTransaction;

    const service = new InventoryService({} as PrismaService);
    await expect(
      service.moveStock(tx, { batchId: 10n, qtyDelta: -5, movementType: 'ADJUSTMENT', referenceType: 'MANUAL' }),
    ).rejects.toThrow('available: 2');
    expect(tx.stockMovement.create).not.toHaveBeenCalled();
  });
});
