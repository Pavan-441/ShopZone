import { PrismaService } from '../prisma/prisma.service';
import { PurchasesService } from '../purchases/purchases.service';
import { AnalyticsService } from './analytics.service';

describe('AnalyticsService (M6)', () => {
  const purchasesService = {
    createOrder: jest.fn(),
  } as unknown as PurchasesService;

  it('marks expired batches and tags near-expiry batches with clearance discount rules', async () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const in5Days = new Date('2026-12-13T12:00:00Z');
    const in20Days = new Date('2026-12-28T12:00:00Z');

    const prisma = {
      productBatch: {
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
        findMany: jest.fn().mockResolvedValue([
          { id: 10n, expiryDate: in5Days },
          { id: 11n, expiryDate: in20Days },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
      storeSettings: {
        findUnique: jest.fn().mockResolvedValue({
          expiryRescueRulesJson: JSON.stringify([
            { daysLeft: 7, discountPct: 30 },
            { daysLeft: 15, discountPct: 15 },
            { daysLeft: 30, discountPct: 10 },
          ]),
        }),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma, purchasesService);
    const result = await service.runExpiryRescue(now);

    expect(result.expiredCount).toBe(2);
    expect(result.clearanceTaggedCount).toBe(2);
    expect(prisma.productBatch.update).toHaveBeenNthCalledWith(1, {
      where: { id: 10n },
      data: { isClearance: true, clearanceDiscountPct: 30 },
    });
    expect(prisma.productBatch.update).toHaveBeenNthCalledWith(2, {
      where: { id: 11n },
      data: { isClearance: true, clearanceDiscountPct: 10 },
    });
  });

  it('computes 30-day sales velocity, flags low-stock items, and groups by preferredSupplier', async () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const prisma = {
      stockMovement: {
        groupBy: jest.fn().mockResolvedValue([
          { productId: 1n, _sum: { qtyDelta: -60 } }, // avgDailySales = 2
          { productId: 2n, _sum: { qtyDelta: -3 } },  // avgDailySales = 0.1
        ]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1n,
            name: 'Amul Milk 1L',
            sku: 'MLK-1',
            category: 'Dairy',
            price: 60,
            reorderLevel: 10,
            packSize: 6,
            preferredSupplier: { id: 5n, name: 'Amul Dist', phone: '9999999999' },
            batches: [{ availableQty: 8, purchaseRate: 48 }],
          },
          {
            id: 2n,
            name: 'Healthy Stock Item',
            sku: 'HSI-1',
            category: 'Snacks',
            price: 50,
            reorderLevel: 5,
            packSize: 1,
            preferredSupplier: { id: 5n, name: 'Amul Dist', phone: '9999999999' },
            batches: [{ availableQty: 50, purchaseRate: 35 }],
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma, purchasesService);
    const copilot = await service.getReorderCopilot(now);

    expect(copilot.totalFlagged).toBe(1);
    expect(copilot.suppliers).toHaveLength(1);
    expect(copilot.suppliers[0].supplierName).toBe('Amul Dist');
    expect(copilot.suppliers[0].items[0]).toMatchObject({
      productId: 1,
      availableStock: 8,
      avgDailySales: 2,
      daysLeft: 4,
      suggestedOrderQty: 20, // max(6, ceil(2*14) - 8) = 20
      expectedRate: 48,
    });
  });

  it('aggregates P&L across online orders and POS bills and GST summary by month', async () => {
    const now = new Date('2026-12-08T12:00:00Z');
    const in10Days = new Date('2026-12-18T12:00:00Z');
    const prisma = {
      order: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1n,
            orderNumber: 'ORD-001',
            orderDate: new Date('2026-12-02T10:00:00Z'),
            buyerGstin: null,
            placeOfSupplyStateCode: '36',
            cgstAmount: 9,
            sgstAmount: 9,
            igstAmount: 0,
            totalAmount: 118,
            orderItems: [
              { quantity: 2, subtotal: 118, costPriceSnapshot: 40, product: { category: 'Beverages' } },
            ],
          },
        ]),
      },
      posBill: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 2n,
            billNumber: 'POS-001',
            createdAt: new Date('2026-12-05T14:00:00Z'),
            buyerGstin: '36AABCS1429B1ZS',
            placeOfSupplyStateCode: '36',
            cgstAmount: 5,
            sgstAmount: 5,
            igstAmount: 0,
            totalAmount: 210,
            totalCost: 120,
            items: [
              { qty: 3, lineTotal: 210, unitCost: 40, product: { category: 'Snacks' } },
            ],
          },
        ]),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 1n,
            reorderLevel: 10,
            batches: [{ availableQty: 5, purchaseRate: 30, expiryDate: in10Days }],
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma, purchasesService);
    const pnl = await service.getPnlReport(now);

    expect(pnl.onlineRevenue).toBe(118);
    expect(pnl.onlineCost).toBe(80);
    expect(pnl.posRevenue).toBe(210);
    expect(pnl.posCost).toBe(120);
    expect(pnl.totalRevenue).toBe(328);
    expect(pnl.totalCost).toBe(200);
    expect(pnl.grossProfit).toBe(128);
    expect(pnl.expiringSoonValue).toBe(150);
    expect(pnl.lowStockCount).toBe(1);
    expect(pnl.byCategory).toHaveLength(2);

    const gst = await service.getGstReport('2026-12');
    expect(gst.orderCount).toBe(1);
    expect(gst.posBillCount).toBe(1);
    expect(gst.totalCgst).toBe(14);
    expect(gst.totalSgst).toBe(14);
    expect(gst.totalIgst).toBe(0);
    expect(gst.totalTax).toBe(28);
    expect(gst.totalTaxable).toBe(300);
    expect(gst.totalAmount).toBe(328);
    expect(gst.rows).toHaveLength(2);
  });

  it('builds NIC E-Invoice v1.1 JSON and generates IRN + E-Way Bill when > Rs.50,000', async () => {
    const prisma = {
      storeSettings: {
        findFirst: jest.fn().mockResolvedValue({
          gstin: '36AABCS1429B1ZB',
          legalName: 'ShopZone Retail Pvt Ltd',
          stateCode: '36',
          address: 'Hyderabad',
        }),
      },
      posBill: {
        findUnique: jest.fn().mockResolvedValue({
          id: 55n,
          billNumber: 'POS-2026-00055',
          buyerGstin: '36AABCU9603R1ZM',
          placeOfSupplyStateCode: '36',
          subtotal: 50000,
          discountAmount: 0,
          cgstAmount: 4500,
          sgstAmount: 4500,
          igstAmount: 0,
          roundOff: 0,
          totalAmount: 59000,
          irn: null,
          ackNo: null,
          ewayBillNo: null,
          vehicleNo: 'TS09AB1234',
          transportDistanceKm: 45,
          createdAt: new Date('2026-12-09T10:00:00Z'),
          customer: { name: 'Sri Sai Mart', businessName: 'Sri Sai Mart Pvt Ltd' },
          items: [
            {
              productName: 'Cooking Oil Tin 15L',
              hsnCode: '1512',
              qty: 20,
              unitPrice: 2950,
              discountAmount: 0,
              gstRate: 18,
              taxableAmount: 50000,
              taxAmount: 9000,
              lineTotal: 59000,
              product: { unit: 'TIN', hsnCode: '1512', gstRate: 18 },
            },
          ],
        }),
        update: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 55n,
          billNumber: 'POS-2026-00055',
          ...data,
        })),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma, purchasesService);
    const einv = await service.getEinvoiceJson('POS', 55);
    expect(einv.Version).toBe('1.1');
    expect(einv.ewayBillRequired).toBe(true);
    expect(einv.TranDtls.SupTyp).toBe('B2B');
    expect(einv.ValDtls.TotInvVal).toBe(59000);
    expect(einv.ItemList).toHaveLength(1);
    expect(einv.EwbDtls.VehNo).toBe('TS09AB1234');

    const generated = await service.generateEwayAndIrn('POS', 55, {
      vehicleNo: 'ts09xy9999',
      transportDistanceKm: 120,
    });
    expect(generated.ewayBillRequired).toBe(true);
    expect(generated.irn).toHaveLength(64);
    expect(generated.ewayBillNo).toMatch(/^EWB\d+/);
    expect(generated.vehicleNo).toBe('TS09XY9999');
    expect(generated.transportDistanceKm).toBe(120);
  });

  it('reconciles GSTR-2A/2B entries into MATCHED, MISMATCHED, MISSING_IN_BOOKS, and MISSING_IN_PORTAL', async () => {
    const prisma = {
      purchaseBill: {
        findMany: jest.fn().mockResolvedValue([
          {
            supplierBillNo: 'INV-101',
            billDate: new Date('2026-12-02T00:00:00Z'),
            subtotal: 10000,
            cgstAmount: 900,
            sgstAmount: 900,
            igstAmount: 0,
            totalAmount: 11800,
            supplier: { name: 'Alpha Dist', gstin: '36AAAAA1111A1Z1' },
          },
          {
            supplierBillNo: 'INV-102',
            billDate: new Date('2026-12-03T00:00:00Z'),
            subtotal: 5000,
            cgstAmount: 450,
            sgstAmount: 450,
            igstAmount: 0,
            totalAmount: 5900,
            supplier: { name: 'Beta Traders', gstin: '36BBBBB2222B1Z2' },
          },
          {
            supplierBillNo: 'INV-103',
            billDate: new Date('2026-12-04T00:00:00Z'),
            subtotal: 2000,
            cgstAmount: 180,
            sgstAmount: 180,
            igstAmount: 0,
            totalAmount: 2360,
            supplier: { name: 'Gamma Supply', gstin: '36CCCCC3333C1Z3' },
          },
        ]),
      },
    } as unknown as PrismaService;

    const service = new AnalyticsService(prisma, purchasesService);
    const res = await service.reconcileGstr2a(
      {
        month: '2026-12',
        entries: [
          {
            supplierGstin: '36AAAAA1111A1Z1',
            supplierBillNo: 'INV-101',
            taxableAmount: 10000,
            taxAmount: 1800,
            totalAmount: 11800,
          },
          {
            supplierGstin: '36BBBBB2222B1Z2',
            supplierBillNo: 'INV-102',
            taxableAmount: 5000,
            taxAmount: 500, // mismatch vs 900 in books
            totalAmount: 5500,
          },
          {
            supplierGstin: '36DDDDD4444D1Z4',
            supplierBillNo: 'INV-999',
            taxableAmount: 1000,
            taxAmount: 180,
            totalAmount: 1180,
          },
        ],
      },
      1,
    );

    expect(res.summary.matched).toBe(1);
    expect(res.summary.mismatched).toBe(1);
    expect(res.summary.missingInBooks).toBe(1);
    expect(res.summary.missingInPortal).toBe(1);
    expect(res.summary.eligibleItc).toBe(1800);
    // atRiskItc = 900 (mismatched max) + 180 (missingInBooks) + 360 (missingInPortal) = 1440
    expect(res.summary.atRiskItc).toBe(1440);
    expect(res.rows.map((r) => r.status)).toEqual([
      'MATCHED',
      'MISMATCHED',
      'MISSING_IN_BOOKS',
      'MISSING_IN_PORTAL',
    ]);
  });
});
