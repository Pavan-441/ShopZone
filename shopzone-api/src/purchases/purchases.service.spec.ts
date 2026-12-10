import { PrismaService } from '../prisma/prisma.service';
import { PurchasesService } from './purchases.service';

describe('PurchasesService (GRN & Supplier Ledger)', () => {
  it('posts a purchase bill with freeQty, creates batch, logs PURCHASE_IN, and updates supplier payable', async () => {
    const tx = {
      purchaseBill: {
        create: jest.fn().mockResolvedValue({ id: 100n, billNumber: 'BILL-2026-TEST' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 100n, totalAmount: 1050, paymentStatus: 'PARTIAL' }),
      },
      product: {
        findFirst: jest.fn().mockResolvedValue({ id: 1n, name: 'Thums Up', active: true }),
      },
      productBatch: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 20n, availableQty: 12 }),
      },
      purchaseBillItem: { create: jest.fn().mockResolvedValue({}) },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
      purchaseOrderItem: {
        findFirst: jest.fn().mockResolvedValue({ id: 5n, orderedQty: 10, receivedQty: 0 }),
        update: jest.fn().mockResolvedValue({}),
        findMany: jest.fn().mockResolvedValue([{ id: 5n, orderedQty: 10, receivedQty: 10 }]),
      },
      purchaseOrder: { update: jest.fn().mockResolvedValue({}) },
      supplier: { update: jest.fn().mockResolvedValue({}) },
      partyLedger: { create: jest.fn().mockResolvedValue({}) },
    };

    const prisma = {
      supplier: { findFirst: jest.fn().mockResolvedValue({ id: 2n, name: 'Metro Wholesale', currentPayable: 0, active: true }) },
      purchaseOrder: { findUnique: jest.fn().mockResolvedValue({ id: 3n }) },
      $transaction: jest.fn().mockImplementation((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    const service = new PurchasesService(prisma);
    const result = await service.createBill(
      {
        supplierId: 2,
        supplierBillNo: 'INV-889',
        purchaseOrderId: 3,
        paidAmount: 500,
        items: [
          {
            productId: 1,
            batchNumber: 'b-feb',
            qty: 10,
            freeQty: 2,
            purchaseRate: 100,
            mrp: 150,
            sellingPrice: 140,
            gstRate: 5,
          },
        ],
      },
      1,
    );

    expect(result.paymentStatus).toBe('PARTIAL');
    expect(tx.productBatch.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ batchNumber: 'B-FEB', initialQty: 12, availableQty: 12 }),
      }),
    );
    expect(tx.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ movementType: 'PURCHASE_IN', qtyDelta: 12 }),
      }),
    );
    expect(tx.purchaseOrder.update).toHaveBeenCalledWith({
      where: { id: 3n },
      data: { status: 'RECEIVED' },
    });
    // Total = 10*100*(1.05) = 1050; paid = 500 => net payable = 550
    expect(tx.supplier.update).toHaveBeenCalledWith({
      where: { id: 2n },
      data: { currentPayable: 550 },
    });
  });

  it('converts SECONDARY unit qty, freeQty, and purchaseRate to base units when conversionFactor > 1', async () => {
    const tx = {
      purchaseBill: {
        create: jest.fn().mockResolvedValue({ id: 101n, billNumber: 'BILL-2026-BOX' }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 101n, totalAmount: 480, paymentStatus: 'PAID' }),
      },
      product: {
        findFirst: jest.fn().mockResolvedValue({
          id: 1n,
          name: 'Biscuit Pack',
          unit: 'PCS',
          secondaryUnit: 'BOX',
          conversionFactor: 24,
          active: true,
        }),
      },
      productBatch: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 21n, availableQty: 72 }),
      },
      purchaseBillItem: { create: jest.fn().mockResolvedValue({}) },
      stockMovement: { create: jest.fn().mockResolvedValue({}) },
      supplier: { update: jest.fn().mockResolvedValue({}) },
      partyLedger: { create: jest.fn().mockResolvedValue({}) },
    };

    const prisma = {
      supplier: { findFirst: jest.fn().mockResolvedValue({ id: 2n, name: 'Metro Wholesale', currentPayable: 0, active: true }) },
      $transaction: jest.fn().mockImplementation((cb: (t: typeof tx) => unknown) => cb(tx)),
    } as unknown as PrismaService;

    const service = new PurchasesService(prisma);
    await service.createBill(
      {
        supplierId: 2,
        supplierBillNo: 'INV-BOX-1',
        paidAmount: 480,
        items: [
          {
            productId: 1,
            batchNumber: 'b-box',
            qty: 2,
            freeQty: 1,
            unitMode: 'SECONDARY',
            purchaseRate: 240, // Rs 240 per BOX -> Rs 10 per PCS
            mrp: 15,
            sellingPrice: 12,
            gstRate: 0,
          },
        ],
      },
      1,
    );

    expect(tx.productBatch.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          initialQty: 72,
          availableQty: 72,
          purchaseRate: 10,
        }),
      }),
    );
    expect(tx.stockMovement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ qtyDelta: 72 }),
      }),
    );
  });
});
