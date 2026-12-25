import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { istMonth, istMonthRange } from '../common/document-numbers';
import { r2 as round2 } from '../common/money';
import { PrismaService } from '../prisma/prisma.service';
import { clearancePrice as clearancePriceOf } from '../promos/line-offers';
import { field, parseJson } from '../settings/module-flags';
import { PurchasesService } from '../purchases/purchases.service';
import { CreateDraftPoDto, PortalNumbersDto, Gstr2aReconcileDto } from './dto/analytics.dto';

export interface ExpiryRescueRule {
  daysLeft: number;
  discountPct: number;
}

const DEFAULT_EXPIRY_RESCUE_RULES: ExpiryRescueRule[] = [
  { daysLeft: 7, discountPct: 30 },
  { daysLeft: 15, discountPct: 15 },
  { daysLeft: 30, discountPct: 10 },
];

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** A rule from the store's settings, or null when it is not shaped like one. */
function toRescueRule(value: unknown): ExpiryRescueRule | null {
  const daysLeft = field(value, 'daysLeft');
  const discountPct = field(value, 'discountPct');
  return typeof daysLeft === 'number' && typeof discountPct === 'number'
    ? { daysLeft, discountPct }
    : null;
}

/**
 * Town and PIN code for the e-invoice, read from the end of the store's address ("..., Hyderabad, Telangana - 500081").
 * Null when the address has no PIN: the government form needs the real one, so nothing is guessed.
 */
function placeFromAddress(address: string | null): { Loc: string; Pin: number } | null {
  const pin = /\b([1-9]\d{5})\b(?!.*\b[1-9]\d{5}\b)/.exec(address ?? '');
  if (!address || !pin) return null;
  const parts = address
    .slice(0, pin.index)
    .split(',')
    .map((part) => part.replace(/[\s-]+$/, '').trim())
    .filter(Boolean);
  return { Loc: parts.at(-2) ?? parts.at(-1) ?? address, Pin: Number(pin[1]) };
}

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly purchasesService: PurchasesService,
  ) {}

  private parseRules(raw?: string | null): ExpiryRescueRule[] {
    const parsed = parseJson(raw);
    const rules = Array.isArray(parsed)
      ? parsed
          .map(toRescueRule)
          .filter((rule) => rule !== null)
          .sort((a, b) => a.daysLeft - b.daysLeft)
      : [];
    return rules.length > 0 ? rules : DEFAULT_EXPIRY_RESCUE_RULES;
  }

  /**
   * Marks expired batches as EXPIRED and tags near-expiry active batches with
   * clearance discounts based on store_settings.expiry_rescue_rules_json.
   */
  async runExpiryRescue(now = new Date(), storeId = 1) {
    const expiredResult = await this.prisma.productBatch.updateMany({
      where: {
        storeId: BigInt(storeId),
        status: 'ACTIVE',
        expiryDate: { not: null, lte: now },
      },
      data: {
        status: 'EXPIRED',
        isClearance: false,
        clearanceDiscountPct: 0,
      },
    });

    const settings = await this.prisma.storeSettings.findUnique({
      where: { id: BigInt(storeId) },
    });
    const rules = this.parseRules(settings?.expiryRescueRulesJson);
    const maxDays = Math.max(...rules.map((r) => r.daysLeft));
    const horizon = new Date(now.getTime() + maxDays * MS_PER_DAY);

    const candidates = await this.prisma.productBatch.findMany({
      where: {
        storeId: BigInt(storeId),
        status: 'ACTIVE',
        availableQty: { gt: 0 },
        expiryDate: { gt: now, lte: horizon },
      },
      select: { id: true, expiryDate: true },
    });

    let clearanceTaggedCount = 0;
    for (const batch of candidates) {
      if (!batch.expiryDate) continue;
      const daysLeft = Math.ceil((batch.expiryDate.getTime() - now.getTime()) / MS_PER_DAY);
      const matched = rules.find((r) => daysLeft <= r.daysLeft);
      if (matched) {
        await this.prisma.productBatch.update({
          where: { id: batch.id },
          data: {
            isClearance: true,
            clearanceDiscountPct: matched.discountPct,
          },
        });
        clearanceTaggedCount++;
      }
    }

    return {
      expiredCount: expiredResult.count,
      clearanceTaggedCount,
      rules,
    };
  }

  /**
   * Public endpoint payload: active non-expired clearance batches joined with product.
   */
  async getClearanceDeals(now = new Date(), storeId = 1) {
    const batches = await this.prisma.productBatch.findMany({
      where: {
        storeId: BigInt(storeId),
        status: 'ACTIVE',
        isClearance: true,
        availableQty: { gt: 0 },
        OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
        product: { active: true },
      },
      include: {
        product: {
          select: { id: true, name: true, imageUrl: true, category: true, price: true },
        },
      },
      orderBy: { expiryDate: 'asc' },
    });

    return batches.map((b) => {
      const originalPrice = round2(b.sellingPrice || b.product.price || 0);
      const clearanceDiscountPct = Number(b.clearanceDiscountPct || 0);
      const clearancePrice = clearancePriceOf(originalPrice, clearanceDiscountPct);
      return {
        batchId: Number(b.id),
        productId: Number(b.productId),
        name: b.product.name ?? 'Product',
        imageUrl: b.product.imageUrl ?? null,
        category: b.product.category ?? null,
        originalPrice,
        clearanceDiscountPct,
        clearancePrice,
        availableQty: b.availableQty,
        expiryDate: b.expiryDate ? b.expiryDate.toISOString() : null,
        batchNumber: b.batchNumber,
      };
    });
  }

  /**
   * Smart Reorder Copilot: 30-day sales velocity from stock_movements + active batch stock,
   * flagging items below reorderLevel or <= 7 days of stock left, grouped by preferredSupplier.
   */
  async getReorderCopilot(now = new Date(), storeId = 1) {
    const since = new Date(now.getTime() - 30 * MS_PER_DAY);

    const movements = await this.prisma.stockMovement.groupBy({
      by: ['productId'],
      where: {
        product: { storeId: BigInt(storeId) },
        movementType: { in: ['ONLINE_SALE', 'POS_SALE'] },
        createdAt: { gte: since },
      },
      _sum: { qtyDelta: true },
    });

    const salesMap = new Map<number, number>();
    for (const m of movements) {
      salesMap.set(Number(m.productId), Math.abs(m._sum.qtyDelta ?? 0));
    }

    const products = await this.prisma.product.findMany({
      where: { active: true, storeId: BigInt(storeId) },
      include: {
        preferredSupplier: { select: { id: true, name: true, phone: true } },
        batches: {
          where: {
            status: 'ACTIVE',
            availableQty: { gt: 0 },
            OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
          },
          select: { availableQty: true, purchaseRate: true },
        },
      },
    });

    type CopilotItem = {
      productId: number;
      name: string;
      sku: string | null;
      category: string | null;
      availableStock: number;
      reorderLevel: number;
      packSize: number;
      sold30d: number;
      avgDailySales: number;
      daysLeft: number;
      suggestedOrderQty: number;
      expectedRate: number;
    };

    const supplierGroups = new Map<
      string,
      { supplierId: number | null; supplierName: string; items: CopilotItem[] }
    >();
    let totalFlagged = 0;

    for (const p of products) {
      const pid = Number(p.id);
      const sold30d = salesMap.get(pid) ?? 0;
      const avgDailySales = round2(sold30d / 30);
      const availableStock = p.batches.reduce((s, b) => s + b.availableQty, 0);
      const daysLeft = Math.round((availableStock / Math.max(avgDailySales, 0.01)) * 10) / 10;

      if (availableStock > p.reorderLevel && daysLeft > 7) {
        continue;
      }

      totalFlagged++;
      const packSize = Math.max(1, p.packSize || 1);
      const suggestedOrderQty = Math.max(packSize, Math.ceil(avgDailySales * 14) - availableStock);
      const avgPurchaseRate =
        p.batches.length > 0
          ? round2(p.batches.reduce((s, b) => s + b.purchaseRate, 0) / p.batches.length)
          : round2(p.price * 0.7);

      const supId = p.preferredSupplier ? Number(p.preferredSupplier.id) : null;
      const supName = p.preferredSupplier?.name ?? 'Unassigned Supplier';
      const key = supId !== null ? String(supId) : 'unassigned';

      let group = supplierGroups.get(key);
      if (!group) {
        group = { supplierId: supId, supplierName: supName, items: [] };
        supplierGroups.set(key, group);
      }

      group.items.push({
        productId: pid,
        name: p.name ?? `Product #${pid}`,
        sku: p.sku ?? null,
        category: p.category ?? null,
        availableStock,
        reorderLevel: p.reorderLevel,
        packSize,
        sold30d,
        avgDailySales,
        daysLeft,
        suggestedOrderQty,
        expectedRate: avgPurchaseRate,
      });
    }

    return {
      generatedAt: now.toISOString(),
      totalFlagged,
      suppliers: Array.from(supplierGroups.values()),
    };
  }

  createDraftPo(dto: CreateDraftPoDto, userId?: number) {
    return this.purchasesService.createOrder(
      {
        supplierId: dto.supplierId,
        notes: dto.notes?.trim() || 'Generated via Smart Reorder Copilot',
        items: dto.items,
      },
      userId,
    );
  }

  /**
   * P&L Report across Online Orders (non-cancelled) and POS Bills (COMPLETED),
   * less approved returns, plus expiring-soon inventory value and low-stock product count.
   */
  async getPnlReport(now = new Date(), storeId = 1) {
    const [orders, posBills, products, returns] = await Promise.all([
      this.prisma.order.findMany({
        where: { storeId: BigInt(storeId), orderStatus: { not: 'CANCELLED' } },
        include: {
          orderItems: {
            include: { product: { select: { category: true } } },
          },
        },
      }),
      this.prisma.posBill.findMany({
        where: { storeId: BigInt(storeId), status: 'COMPLETED' },
        include: {
          items: {
            include: { product: { select: { category: true } } },
          },
        },
      }),
      this.prisma.product.findMany({
        where: { active: true, storeId: BigInt(storeId) },
        include: {
          batches: {
            where: {
              status: 'ACTIVE',
              availableQty: { gt: 0 },
              OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
            },
            select: { availableQty: true, purchaseRate: true, expiryDate: true },
          },
        },
      }),
      this.approvedReturns(storeId),
    ]);

    const categoryMap = new Map<string, { revenue: number; cost: number }>();
    const addCategory = (cat: string | null | undefined, rev: number, cost: number) => {
      const key = cat?.trim() || 'Uncategorized';
      const entry = categoryMap.get(key) ?? { revenue: 0, cost: 0 };
      entry.revenue += rev;
      entry.cost += cost;
      categoryMap.set(key, entry);
    };

    let onlineRevenue = 0;
    let onlineCost = 0;
    for (const o of orders) {
      onlineRevenue += o.totalAmount ?? 0;
      for (const item of o.orderItems) {
        const lineCost = (item.costPriceSnapshot ?? 0) * item.quantity;
        onlineCost += lineCost;
        addCategory(item.product?.category, item.subtotal ?? 0, lineCost);
      }
    }

    // Refunds come off revenue. Goods put back on the shelf come off cost; a replacement sent out adds its cost again.
    for (const ret of returns) {
      const refunded = ret.resolution === 'REPLACEMENT' ? 0 : 1;
      for (const item of ret.items) {
        const sold = ret.order?.orderItems.find((oi) => oi.productId === item.productId);
        const unitsOnCost = (item.condition === 'SEALED_RESELLABLE' ? -item.qty : 0) + (refunded ? 0 : item.qty);
        const cost = unitsOnCost * (sold?.costPriceSnapshot ?? 0);
        const revenue = -item.refundLineAmount * refunded;
        onlineRevenue += revenue;
        onlineCost += cost;
        addCategory(sold?.product.category, revenue, cost);
      }
    }

    let posRevenue = 0;
    let posCost = 0;
    for (const b of posBills) {
      posRevenue += b.totalAmount ?? 0;
      posCost += b.totalCost ?? 0;
      for (const item of b.items) {
        const lineCost = (item.unitCost ?? 0) * item.qty;
        addCategory(item.product?.category, item.lineTotal ?? 0, lineCost);
      }
    }

    const totalRevenue = round2(onlineRevenue + posRevenue);
    const totalCost = round2(onlineCost + posCost);
    const grossProfit = round2(totalRevenue - totalCost);
    const grossMarginPct = totalRevenue > 0 ? round2((grossProfit / totalRevenue) * 100) : 0;

    const horizon = new Date(now.getTime() + 30 * MS_PER_DAY);
    let expiringSoonValue = 0;
    let lowStockCount = 0;

    for (const p of products) {
      let stock = 0;
      for (const b of p.batches) {
        stock += b.availableQty;
        if (b.expiryDate && b.expiryDate <= horizon) {
          expiringSoonValue += b.availableQty * b.purchaseRate;
        }
      }
      if (stock <= p.reorderLevel) {
        lowStockCount++;
      }
    }

    const byCategory = Array.from(categoryMap.entries())
      .map(([category, v]) => {
        const revenue = round2(v.revenue);
        const cost = round2(v.cost);
        const profit = round2(revenue - cost);
        const marginPct = revenue > 0 ? round2((profit / revenue) * 100) : 0;
        return { category, revenue, cost, profit, marginPct };
      })
      .sort((a, b) => b.revenue - a.revenue);

    return {
      onlineRevenue: round2(onlineRevenue),
      onlineCost: round2(onlineCost),
      posRevenue: round2(posRevenue),
      posCost: round2(posCost),
      totalRevenue,
      totalCost,
      grossProfit,
      grossMarginPct,
      expiringSoonValue: round2(expiringSoonValue),
      lowStockCount,
      byCategory,
    };
  }

  /** Approved or completed returns of online orders (optionally by approval date), with the order lines they came from. */
  private approvedReturns(storeId: number, resolvedAt?: { gte: Date; lt: Date }) {
    return this.prisma.returnRequest.findMany({
      where: {
        storeId: BigInt(storeId),
        status: { in: ['APPROVED', 'COMPLETED'] },
        order: { orderStatus: { not: 'CANCELLED' } },
        ...(resolvedAt ? { resolvedAt, creditNoteNo: { not: null } } : {}),
      },
      include: {
        items: true,
        order: { include: { orderItems: { include: { product: { select: { category: true } } } } } },
      },
      orderBy: { resolvedAt: 'asc' },
    });
  }

  /**
   * GST Summary (GSTR-1/3B ready) for a given YYYY-MM month in Indian time (defaults to the
   * current month). Credit notes are negative rows in the month they were issued.
   */
  async getGstReport(month?: string, storeId = 1) {
    const targetMonth = month?.trim() || istMonth();
    const range = istMonthRange(targetMonth);
    if (!range) throw new BadRequestException('month must be in YYYY-MM format, 01 to 12');
    const { start, end } = range;

    const [orders, posBills, creditNotes] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          storeId: BigInt(storeId),
          orderStatus: { not: 'CANCELLED' },
          orderDate: { gte: start, lt: end },
        },
        orderBy: { orderDate: 'asc' },
      }),
      this.prisma.posBill.findMany({
        where: {
          storeId: BigInt(storeId),
          status: 'COMPLETED',
          createdAt: { gte: start, lt: end },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.approvedReturns(storeId, { gte: start, lt: end }),
    ]);

    type GstRow = {
      id: number;
      source: 'ONLINE' | 'POS' | 'CREDIT_NOTE';
      invoiceNumber: string;
      date: string;
      buyerGstin: string | null;
      placeOfSupply: string;
      taxableAmount: number;
      cgstAmount: number;
      sgstAmount: number;
      igstAmount: number;
      totalTax: number;
      totalAmount: number;
      irn: string | null;
      ackNo: string | null;
      ewayBillNo: string | null;
    };

    const rows: GstRow[] = [];

    for (const o of orders) {
      const cgst = round2(o.cgstAmount ?? 0);
      const sgst = round2(o.sgstAmount ?? 0);
      const igst = round2(o.igstAmount ?? 0);
      const tax = round2(cgst + sgst + igst);
      const taxable = round2((o.totalAmount ?? 0) - tax);
      rows.push({
        id: Number(o.id),
        source: 'ONLINE',
        invoiceNumber: o.orderNumber || `ORD-${o.id}`,
        date: o.orderDate.toISOString(),
        buyerGstin: o.buyerGstin ?? null,
        placeOfSupply: o.placeOfSupplyStateCode || '36',
        taxableAmount: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        totalTax: tax,
        totalAmount: round2(o.totalAmount ?? 0),
        irn: o.irn ?? null,
        ackNo: o.ackNo ?? null,
        ewayBillNo: o.ewayBillNo ?? null,
      });
    }

    for (const b of posBills) {
      const cgst = round2(b.cgstAmount ?? 0);
      const sgst = round2(b.sgstAmount ?? 0);
      const igst = round2(b.igstAmount ?? 0);
      const tax = round2(cgst + sgst + igst);
      const taxable = round2((b.totalAmount ?? 0) - tax);
      rows.push({
        id: Number(b.id),
        source: 'POS',
        invoiceNumber: b.billNumber,
        date: b.createdAt.toISOString(),
        buyerGstin: b.buyerGstin ?? null,
        placeOfSupply: b.placeOfSupplyStateCode || '36',
        taxableAmount: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        totalTax: tax,
        totalAmount: round2(b.totalAmount ?? 0),
        irn: b.irn ?? null,
        ackNo: b.ackNo ?? null,
        ewayBillNo: b.ewayBillNo ?? null,
      });
    }

    for (const note of creditNotes) {
      const { order } = note;
      if (!order) continue;
      const tax = round2(
        note.items.reduce((sum, item) => {
          const sold = order.orderItems.find((oi) => oi.productId === item.productId);
          return sum + (sold ? (sold.taxAmount * item.qty) / sold.quantity : 0);
        }, 0),
      );
      const interState = order.igstAmount > 0;
      const cgst = interState ? 0 : round2(tax / 2);
      rows.push({
        id: Number(note.id),
        source: 'CREDIT_NOTE',
        invoiceNumber: note.creditNoteNo ?? note.returnNumber,
        date: (note.resolvedAt ?? note.createdAt).toISOString(),
        buyerGstin: order.buyerGstin,
        placeOfSupply: order.placeOfSupplyStateCode,
        taxableAmount: round2(tax - note.refundAmount),
        cgstAmount: round2(-cgst),
        sgstAmount: interState ? 0 : round2(cgst - tax),
        igstAmount: interState ? -tax : 0,
        totalTax: -tax,
        totalAmount: -note.refundAmount,
        irn: null,
        ackNo: null,
        ewayBillNo: null,
      });
    }

    rows.sort((a, b) => a.date.localeCompare(b.date));

    const totalTaxable = round2(rows.reduce((s, r) => s + r.taxableAmount, 0));
    const totalCgst = round2(rows.reduce((s, r) => s + r.cgstAmount, 0));
    const totalSgst = round2(rows.reduce((s, r) => s + r.sgstAmount, 0));
    const totalIgst = round2(rows.reduce((s, r) => s + r.igstAmount, 0));
    const totalTax = round2(totalCgst + totalSgst + totalIgst);
    const totalAmount = round2(rows.reduce((s, r) => s + r.totalAmount, 0));

    return {
      month: targetMonth,
      orderCount: orders.length,
      posBillCount: posBills.length,
      creditNoteCount: creditNotes.length,
      totalTaxable,
      totalCgst,
      totalSgst,
      totalIgst,
      totalTax,
      totalAmount,
      rows,
    };
  }

  /**
   * Balance Sheet snapshot: Assets (Cash/Bank collected, Inventory Stock Value, Customer Baaki Receivables)
   * vs Liabilities (Supplier Payables, Customer Credit Notes).
   */
  async getBalanceSheet(storeId = 1) {
    const now = new Date();
    const [paidOrders, completedPos, activeBatches, customers, suppliers, pnl] = await Promise.all([
      this.prisma.order.findMany({
        where: { storeId: BigInt(storeId), orderStatus: { not: 'CANCELLED' }, paymentStatus: 'PAID', paymentMethod: { not: 'KHATA' } },
        select: { totalAmount: true },
      }),
      this.prisma.posBill.findMany({
        where: { storeId: BigInt(storeId), status: 'COMPLETED' },
        include: { payments: true },
      }),
      this.prisma.productBatch.findMany({
        where: {
          storeId: BigInt(storeId),
          status: 'ACTIVE',
          availableQty: { gt: 0 },
          OR: [{ expiryDate: null }, { expiryDate: { gt: now } }],
        },
        select: { availableQty: true, purchaseRate: true },
      }),
      this.prisma.user.findMany({
        where: { active: true, storeId: BigInt(storeId) },
        select: { currentBalance: true },
      }),
      this.prisma.supplier.findMany({
        where: { active: true, storeId: BigInt(storeId) },
        select: { currentPayable: true },
      }),
      this.getPnlReport(now, storeId),
    ]);

    const onlineCash = paidOrders.reduce((s, o) => s + (o.totalAmount ?? 0), 0);
    let posCash = 0;
    for (const b of completedPos) {
      const nonKhata = b.payments
        .filter((p) => p.method !== 'KHATA_CREDIT')
        .reduce((s, p) => s + p.amount, 0);
      posCash += nonKhata;
    }
    const cashAndBank = round2(onlineCash + posCash);
    const inventoryValuation = round2(
      activeBatches.reduce((s, b) => s + b.availableQty * b.purchaseRate, 0),
    );
    const customerReceivables = round2(
      customers.filter((c) => c.currentBalance > 0).reduce((s, c) => s + c.currentBalance, 0),
    );
    const totalAssets = round2(cashAndBank + inventoryValuation + customerReceivables);

    const supplierPayables = round2(
      suppliers.filter((s) => s.currentPayable > 0).reduce((sum, s) => sum + s.currentPayable, 0),
    );
    const customerAdvances = round2(
      customers.filter((c) => c.currentBalance < 0).reduce((s, c) => s + Math.abs(c.currentBalance), 0),
    );
    const totalLiabilities = round2(supplierPayables + customerAdvances);
    const netEquity = round2(totalAssets - totalLiabilities);

    return {
      asOf: now.toISOString(),
      assets: {
        cashAndBank,
        inventoryValuation,
        customerReceivables,
        totalAssets,
      },
      liabilities: {
        supplierPayables,
        customerAdvances,
        totalLiabilities,
      },
      equity: {
        netEquity,
        grossProfit: pnl.grossProfit,
        grossMarginPct: pnl.grossMarginPct,
      },
    };
  }

  /**
   * Unified Ledger Book / Statements across PartyLedgers (Customer Khata & Supplier Payables)
   * and Sales Vouchers (Online + POS), filterable by date range and partyType.
   */
  async getLedgerBook(from?: string, to?: string, partyType?: string, storeId = 1) {
    const startDate = from ? new Date(`${from}T00:00:00.000+05:30`) : undefined;
    const endDate = to ? new Date(`${to}T23:59:59.999+05:30`) : undefined;
    const dateFilter =
      startDate || endDate
        ? {
            ...(startDate ? { gte: startDate } : {}),
            ...(endDate ? { lte: endDate } : {}),
          }
        : undefined;

    const [ledgers, users, suppliers, posBills, orders] = await Promise.all([
      this.prisma.partyLedger.findMany({
        where: {
          storeId: BigInt(storeId),
          ...(dateFilter ? { createdAt: dateFilter } : {}),
          ...(partyType && (partyType === 'CUSTOMER' || partyType === 'SUPPLIER') ? { partyType } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 300,
      }),
      this.prisma.user.findMany({
        where: { storeId: BigInt(storeId) },
        select: { id: true, name: true, businessName: true },
      }),
      this.prisma.supplier.findMany({
        where: { storeId: BigInt(storeId) },
        select: { id: true, name: true },
      }),
      partyType && partyType !== 'ALL' && partyType !== 'SALES'
        ? Promise.resolve([])
        : this.prisma.posBill.findMany({
            where: {
              storeId: BigInt(storeId),
              status: 'COMPLETED',
              ...(dateFilter ? { createdAt: dateFilter } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: 150,
          }),
      partyType && partyType !== 'ALL' && partyType !== 'SALES'
        ? Promise.resolve([])
        : this.prisma.order.findMany({
            where: {
              storeId: BigInt(storeId),
              orderStatus: { not: 'CANCELLED' },
              ...(dateFilter ? { orderDate: dateFilter } : {}),
            },
            include: { user: { select: { name: true, businessName: true } } },
            orderBy: { orderDate: 'desc' },
            take: 150,
          }),
    ]);

    const userMap = new Map(users.map((u) => [Number(u.id), u.businessName || u.name]));
    const supMap = new Map(suppliers.map((s) => [Number(s.id), s.name]));

    const entries: Array<{
      id: string;
      date: string;
      source: string;
      voucherNo: string;
      partyName: string;
      entryType: string;
      paymentMode: string;
      amount: number;
      notes: string;
    }> = [];

    if (!partyType || partyType === 'ALL' || partyType === 'CUSTOMER' || partyType === 'SUPPLIER') {
      for (const l of ledgers) {
        const pid = Number(l.partyId);
        const partyName =
          l.partyType === 'CUSTOMER'
            ? userMap.get(pid) ?? `Customer #${pid}`
            : supMap.get(pid) ?? `Supplier #${pid}`;
        entries.push({
          id: `PL-${l.id}`,
          date: l.createdAt.toISOString(),
          source: l.partyType === 'CUSTOMER' ? 'KHATA' : 'SUPPLIER',
          voucherNo: l.referenceId ? `${l.referenceType ?? 'REF'}-${l.referenceId}` : `LED-${l.id}`,
          partyName,
          entryType: l.entryType,
          paymentMode: l.paymentMode ?? '—',
          amount: round2(l.amount),
          notes: l.notes ?? '',
        });
      }
    }

    for (const b of posBills) {
      entries.push({
        id: `POS-${b.id}`,
        date: b.createdAt.toISOString(),
        source: 'POS_SALE',
        voucherNo: b.billNumber,
        partyName: b.customerName || 'Walk-in Cash Sale',
        entryType: 'CREDIT',
        paymentMode: b.dueAmount > 0 ? 'PARTIAL/BAAKI' : 'SETTLED',
        amount: round2(b.totalAmount),
        notes: b.dueAmount > 0 ? `Paid ₹${b.paidAmount} · Baaki ₹${b.dueAmount}` : 'POS Sale',
      });
    }

    for (const o of orders) {
      entries.push({
        id: `ORD-${o.id}`,
        date: o.orderDate.toISOString(),
        source: 'ONLINE_SALE',
        voucherNo: o.orderNumber || `ORD-${o.id}`,
        partyName: o.user?.businessName || o.user?.name || `User #${o.userId ?? ''}`,
        entryType: 'CREDIT',
        paymentMode: o.paymentMethod,
        amount: round2(o.totalAmount),
        notes: `${o.orderStatus} (${o.paymentStatus})`,
      });
    }

    entries.sort((a, b) => b.date.localeCompare(a.date));

    const totalCredits = round2(entries.filter((e) => e.entryType === 'CREDIT').reduce((s, e) => s + e.amount, 0));
    const totalDebits = round2(entries.filter((e) => e.entryType === 'DEBIT').reduce((s, e) => s + e.amount, 0));

    return {
      totalEntries: entries.length,
      totalCredits,
      totalDebits,
      netFlow: round2(totalCredits - totalDebits),
      entries,
    };
  }

  private normalizeInvoiceSource(source: string): 'ORDER' | 'POS' {
    const upper = (source || '').trim().toUpperCase();
    if (upper === 'ORDER' || upper === 'ONLINE') return 'ORDER';
    if (upper === 'POS') return 'POS';
    throw new BadRequestException(`Invalid invoice source "${source}". Must be ORDER or POS.`);
  }

  private formatNicDate(date: Date): string {
    const ist = new Date(date.getTime() + 330 * 60_000);
    const dd = String(ist.getUTCDate()).padStart(2, '0');
    const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${ist.getUTCFullYear()}`;
  }

  /**
   * Builds NIC E-Invoice v1.1 JSON payload for an Order or POS Bill, to upload to the government portal.
   * The seller's GSTIN and PIN code come from the store's own settings; without them there is no export, because a made-up
   * value would produce a document in someone else's name.
   */
  async getEinvoiceJson(source: string, id: number) {
    const kind = this.normalizeInvoiceSource(source);
    const store = await this.prisma.storeSettings.findFirst();
    const sellerState = store?.stateCode || '36';
    const sellerGstin = store?.gstin?.trim();
    if (!sellerGstin) {
      throw new BadRequestException('Add your GSTIN in Settings before exporting an e-invoice');
    }
    const sellerPlace = placeFromAddress(store?.address ?? null);
    if (!sellerPlace) {
      throw new BadRequestException('Add the 6-digit PIN code to the store address in Settings before exporting an e-invoice');
    }
    const sellerLegalName = store?.legalName || store?.storeName || 'ShopZone Retail Pvt Ltd';

    if (kind === 'ORDER') {
      const order = await this.prisma.order.findUnique({
        where: { id: BigInt(id) },
        include: {
          orderItems: { include: { product: true } },
          user: true,
        },
      });
      if (!order) {
        throw new NotFoundException(`Order #${id} not found`);
      }

      const invoiceNumber = order.orderNumber || `ORD-${order.id}`;
      const posState = order.placeOfSupplyStateCode || sellerState;
      const isInterState = posState !== sellerState;
      const totalAmount = round2(order.totalAmount ?? 0);
      const cgstVal = round2(order.cgstAmount ?? 0);
      const sgstVal = round2(order.sgstAmount ?? 0);
      const igstVal = round2(order.igstAmount ?? 0);
      const totalTax = round2(cgstVal + sgstVal + igstVal);
      const assVal = round2(totalAmount - totalTax);

      const ItemList = order.orderItems.map((item, idx) => {
        const qty = item.quantity;
        const unitPrice = round2(item.productPrice);
        const totAmt = round2(unitPrice * qty);
        const discount = round2(item.discountAmount ?? 0);
        const taxAmt = round2(item.taxAmount ?? 0);
        const assAmt = round2(item.taxableAmount ?? Math.max(0, totAmt - discount - taxAmt));
        const itemCgst = isInterState ? 0 : round2(taxAmt / 2);
        const itemSgst = isInterState ? 0 : round2(taxAmt - itemCgst);
        const itemIgst = isInterState ? taxAmt : 0;

        return {
          SlNo: String(idx + 1),
          PrdDesc: item.productName,
          IsServc: 'N',
          HsnCd: item.hsnCode || item.product?.hsnCode || '',
          Qty: qty,
          Unit: (item.product?.unit || 'PCS').toUpperCase(),
          UnitPrice: unitPrice,
          TotAmt: totAmt,
          Discount: discount,
          AssAmt: assAmt,
          GstRt: item.gstRate ?? item.product?.gstRate ?? 0,
          IgstAmt: itemIgst,
          CgstAmt: itemCgst,
          SgstAmt: itemSgst,
          TotItemVal: round2(assAmt + taxAmt),
        };
      });

      return {
        Version: '1.1',
        Irn: order.irn ?? null,
        AckNo: order.ackNo ?? null,
        EwbNo: order.ewayBillNo ?? null,
        ewayBillRequired: totalAmount > 50000,
        TranDtls: {
          TaxSch: 'GST',
          SupTyp: order.buyerGstin ? 'B2B' : 'B2C',
          RegRev: 'N',
          IgstOnIntra: 'N',
        },
        DocDtls: {
          Typ: 'INV',
          No: invoiceNumber,
          Dt: this.formatNicDate(order.orderDate),
        },
        SellerDtls: {
          Gstin: sellerGstin,
          LglNm: sellerLegalName,
          Addr1: store?.address ?? '',
          ...sellerPlace,
          Stcd: sellerState,
        },
        BuyerDtls: {
          Gstin: order.buyerGstin || 'URP',
          LglNm: order.user?.businessName || order.user?.name || 'Walk-in Customer',
          Pos: posState,
          Addr1: order.shippingAddress || 'Local',
          Stcd: posState,
        },
        ItemList,
        ValDtls: {
          AssVal: assVal,
          CgstVal: cgstVal,
          SgstVal: sgstVal,
          IgstVal: igstVal,
          Discount: round2(order.discountAmount ?? 0),
          RndOffAmt: round2(order.roundOff ?? 0),
          TotInvVal: totalAmount,
        },
        EwbDtls: {
          EwbNo: order.ewayBillNo ?? null,
          TransId: null,
          TransName: null,
          Distance: order.transportDistanceKm ?? 0,
          VehNo: order.vehicleNo ?? null,
          VehType: 'R',
        },
      };
    }

    const bill = await this.prisma.posBill.findUnique({
      where: { id: BigInt(id) },
      include: {
        items: { include: { product: true } },
        customer: true,
      },
    });
    if (!bill) {
      throw new NotFoundException(`POS Bill #${id} not found`);
    }

    const posState = bill.placeOfSupplyStateCode || sellerState;
    const isInterState = posState !== sellerState;
    const totalAmount = round2(bill.totalAmount ?? 0);
    const cgstVal = round2(bill.cgstAmount ?? 0);
    const sgstVal = round2(bill.sgstAmount ?? 0);
    const igstVal = round2(bill.igstAmount ?? 0);
    const totalTax = round2(cgstVal + sgstVal + igstVal);
    const assVal = round2(totalAmount - totalTax);

    const ItemList = bill.items.map((item, idx) => {
      const qty = item.qty;
      const unitPrice = round2(item.unitPrice);
      const totAmt = round2(unitPrice * qty);
      const discount = round2(item.discountAmount ?? 0);
      const taxAmt = round2(item.taxAmount ?? 0);
      const assAmt = round2(item.taxableAmount ?? Math.max(0, totAmt - discount - taxAmt));
      const itemCgst = isInterState ? 0 : round2(taxAmt / 2);
      const itemSgst = isInterState ? 0 : round2(taxAmt - itemCgst);
      const itemIgst = isInterState ? taxAmt : 0;

      return {
        SlNo: String(idx + 1),
        PrdDesc: item.productName,
        IsServc: 'N',
        HsnCd: item.hsnCode || item.product?.hsnCode || '',
        Qty: qty,
        Unit: (item.product?.unit || 'PCS').toUpperCase(),
        UnitPrice: unitPrice,
        TotAmt: totAmt,
        Discount: discount,
        AssAmt: assAmt,
        GstRt: item.gstRate ?? item.product?.gstRate ?? 0,
        IgstAmt: itemIgst,
        CgstAmt: itemCgst,
        SgstAmt: itemSgst,
        TotItemVal: round2(item.lineTotal ?? assAmt + taxAmt),
      };
    });

    return {
      Version: '1.1',
      Irn: bill.irn ?? null,
      AckNo: bill.ackNo ?? null,
      EwbNo: bill.ewayBillNo ?? null,
      ewayBillRequired: totalAmount > 50000,
      TranDtls: {
        TaxSch: 'GST',
        SupTyp: bill.buyerGstin ? 'B2B' : 'B2C',
        RegRev: 'N',
        IgstOnIntra: 'N',
      },
      DocDtls: {
        Typ: 'INV',
        No: bill.billNumber,
        Dt: this.formatNicDate(bill.createdAt),
      },
      SellerDtls: {
        Gstin: sellerGstin,
        LglNm: sellerLegalName,
        Addr1: store?.address ?? '',
        ...sellerPlace,
        Stcd: sellerState,
      },
      BuyerDtls: {
        Gstin: bill.buyerGstin || 'URP',
        LglNm: bill.customer?.businessName || bill.customerName || bill.customer?.name || 'Walk-in Customer',
        Pos: posState,
        Addr1: 'Counter Sale',
        Stcd: posState,
      },
      ItemList,
      ValDtls: {
        AssVal: assVal,
        CgstVal: cgstVal,
        SgstVal: sgstVal,
        IgstVal: igstVal,
        Discount: round2(bill.discountAmount ?? 0),
        RndOffAmt: round2(bill.roundOff ?? 0),
        TotInvVal: totalAmount,
      },
      EwbDtls: {
        EwbNo: bill.ewayBillNo ?? null,
        TransId: null,
        TransName: null,
        Distance: bill.transportDistanceKm ?? 0,
        VehNo: bill.vehicleNo ?? null,
        VehType: 'R',
      },
    };
  }

  /**
   * Saves the IRN, acknowledgement and e-way bill numbers that the government portal gave for an invoice. The app is not
   * connected to the portal, so it never produces these numbers itself: staff copy them in. Only the given fields change.
   */
  async savePortalNumbers(source: string, id: number, dto: PortalNumbersDto) {
    const kind = this.normalizeInvoiceSource(source);
    const data = {
      ...(dto.irn !== undefined ? { irn: dto.irn.trim().toLowerCase() || null } : {}),
      ...(dto.ackNo !== undefined ? { ackNo: dto.ackNo.trim() || null } : {}),
      ...(dto.ewayBillNo !== undefined ? { ewayBillNo: dto.ewayBillNo.trim() || null } : {}),
      ...(dto.vehicleNo !== undefined ? { vehicleNo: dto.vehicleNo.trim().toUpperCase() || null } : {}),
      ...(dto.transportDistanceKm !== undefined ? { transportDistanceKm: dto.transportDistanceKm } : {}),
    };
    if (Object.keys(data).length === 0) throw new BadRequestException('Enter at least one number to save');
    const numbers = {
      irn: true,
      ackNo: true,
      ewayBillNo: true,
      vehicleNo: true,
      transportDistanceKm: true,
      totalAmount: true,
    } as const;
    const where = { id: BigInt(id) };
    const saved =
      kind === 'ORDER'
        ? await this.prisma.order.update({ where, data, select: { ...numbers, orderNumber: true } })
        : await this.prisma.posBill.update({ where, data, select: { ...numbers, billNumber: true } });
    const invoiceNumber = 'billNumber' in saved ? saved.billNumber : (saved.orderNumber ?? `ORD-${id}`);
    const { irn, ackNo, ewayBillNo, vehicleNo, transportDistanceKm, totalAmount } = saved;
    return {
      source: kind,
      id,
      invoiceNumber,
      totalAmount,
      ewayBillRequired: totalAmount > 50000,
      irn,
      ackNo,
      ewayBillNo,
      vehicleNo,
      transportDistanceKm,
    };
  }

  /**
   * Reconciles uploaded GSTR-2A / 2B supplier entries against PurchaseBills for the caller's store.
   */
  async reconcileGstr2a(dto: Gstr2aReconcileDto, storeId = 1) {
    let billDateFilter: { gte: Date; lt: Date } | undefined;
    if (dto.month?.trim()) {
      const range = istMonthRange(dto.month);
      if (!range) throw new BadRequestException('month must be in YYYY-MM format, 01 to 12');
      billDateFilter = { gte: range.start, lt: range.end };
    }

    const purchaseBills = await this.prisma.purchaseBill.findMany({
      where: {
        supplier: { storeId: BigInt(storeId) },
        ...(billDateFilter ? { billDate: billDateFilter } : {}),
      },
      include: { supplier: true },
      orderBy: { billDate: 'asc' },
    });

    const makeKey = (gstin: string | null | undefined, billNo: string | null | undefined) =>
      `${(gstin || '').trim().toUpperCase()}::${(billNo || '').trim().toUpperCase()}`;

    const booksMap = new Map<string, typeof purchaseBills[number]>();
    for (const pb of purchaseBills) {
      booksMap.set(makeKey(pb.supplier?.gstin, pb.supplierBillNo), pb);
    }

    const matchedBookKeys = new Set<string>();
    type ReconcileStatus = 'MATCHED' | 'MISMATCHED' | 'MISSING_IN_BOOKS' | 'MISSING_IN_PORTAL';
    type ReconcileRow = {
      status: ReconcileStatus;
      supplierGstin: string;
      supplierName: string | null;
      supplierBillNo: string;
      billDate: string | null;
      booksTaxable: number | null;
      booksTax: number | null;
      booksTotal: number | null;
      portalTaxable: number | null;
      portalTax: number | null;
      portalTotal: number | null;
      taxDiff: number;
      totalDiff: number;
    };

    const rows: ReconcileRow[] = [];
    let matched = 0;
    let mismatched = 0;
    let missingInBooks = 0;
    let missingInPortal = 0;
    let eligibleItc = 0;
    let atRiskItc = 0;

    for (const entry of dto.entries) {
      const key = makeKey(entry.supplierGstin, entry.supplierBillNo);
      const book = booksMap.get(key);
      const portalTaxable = round2(entry.taxableAmount);
      const portalTax = round2(entry.taxAmount);
      const portalTotal = round2(entry.totalAmount);

      if (!book) {
        missingInBooks += 1;
        atRiskItc = round2(atRiskItc + portalTax);
        rows.push({
          status: 'MISSING_IN_BOOKS',
          supplierGstin: entry.supplierGstin.trim().toUpperCase(),
          supplierName: null,
          supplierBillNo: entry.supplierBillNo.trim(),
          billDate: entry.billDate ?? null,
          booksTaxable: null,
          booksTax: null,
          booksTotal: null,
          portalTaxable,
          portalTax,
          portalTotal,
          taxDiff: round2(-portalTax),
          totalDiff: round2(-portalTotal),
        });
        continue;
      }

      matchedBookKeys.add(key);
      const booksTaxable = round2(book.subtotal);
      const booksTax = round2((book.cgstAmount ?? 0) + (book.sgstAmount ?? 0) + (book.igstAmount ?? 0));
      const booksTotal = round2(book.totalAmount);

      const isMatch =
        Math.abs(booksTaxable - portalTaxable) <= 1 &&
        Math.abs(booksTax - portalTax) <= 1 &&
        Math.abs(booksTotal - portalTotal) <= 1;

      if (isMatch) {
        matched += 1;
        eligibleItc = round2(eligibleItc + booksTax);
      } else {
        mismatched += 1;
        atRiskItc = round2(atRiskItc + Math.max(booksTax, portalTax));
      }

      rows.push({
        status: isMatch ? 'MATCHED' : 'MISMATCHED',
        supplierGstin: entry.supplierGstin.trim().toUpperCase(),
        supplierName: book.supplier?.name ?? null,
        supplierBillNo: book.supplierBillNo,
        billDate: book.billDate.toISOString(),
        booksTaxable,
        booksTax,
        booksTotal,
        portalTaxable,
        portalTax,
        portalTotal,
        taxDiff: round2(booksTax - portalTax),
        totalDiff: round2(booksTotal - portalTotal),
      });
    }

    for (const pb of purchaseBills) {
      const key = makeKey(pb.supplier?.gstin, pb.supplierBillNo);
      if (matchedBookKeys.has(key)) continue;

      missingInPortal += 1;
      const booksTaxable = round2(pb.subtotal);
      const booksTax = round2((pb.cgstAmount ?? 0) + (pb.sgstAmount ?? 0) + (pb.igstAmount ?? 0));
      const booksTotal = round2(pb.totalAmount);
      atRiskItc = round2(atRiskItc + booksTax);

      rows.push({
        status: 'MISSING_IN_PORTAL',
        supplierGstin: (pb.supplier?.gstin || 'UNREGISTERED').toUpperCase(),
        supplierName: pb.supplier?.name ?? null,
        supplierBillNo: pb.supplierBillNo,
        billDate: pb.billDate.toISOString(),
        booksTaxable,
        booksTax,
        booksTotal,
        portalTaxable: null,
        portalTax: null,
        portalTotal: null,
        taxDiff: booksTax,
        totalDiff: booksTotal,
      });
    }

    return {
      month: dto.month?.trim() || null,
      summary: {
        matched,
        mismatched,
        missingInBooks,
        missingInPortal,
        eligibleItc,
        atRiskItc,
      },
      rows,
    };
  }

  async getOwnerOverview(storeId = 1, days = 7) {
    const safeDays = [1, 7, 30].includes(days) ? days : 7;
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    if (safeDays > 1) {
      since.setDate(since.getDate() - (safeDays - 1));
    }

    const [openShiftsRaw, closedShiftsRaw, voidedBills, periodBills, periodOrders, recentLogins, store] =
      await Promise.all([
        this.prisma.posShift.findMany({
          where: { storeId: BigInt(storeId), status: 'OPEN' },
          include: {
            cashier: { select: { id: true, name: true, email: true, role: true } },
            bills: {
              where: { status: 'COMPLETED' },
              include: { payments: true },
            },
          },
          orderBy: { openedAt: 'desc' },
        }),
        this.prisma.posShift.findMany({
          where: { storeId: BigInt(storeId), status: 'CLOSED' },
          include: { cashier: { select: { id: true, name: true } } },
          orderBy: { closedAt: 'desc' },
          take: 5,
        }),
        this.prisma.posBill.findMany({
          where: { storeId: BigInt(storeId), status: 'VOIDED', createdAt: { gte: since } },
          select: { id: true, billNumber: true, totalAmount: true, notes: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
          take: 10,
        }),
        this.prisma.posBill.findMany({
          where: { storeId: BigInt(storeId), status: 'COMPLETED', createdAt: { gte: since } },
          select: { totalAmount: true },
        }),
        this.prisma.order.findMany({
          where: { storeId: BigInt(storeId), orderStatus: { not: 'CANCELLED' }, orderDate: { gte: since } },
          select: { totalAmount: true },
        }),
        this.prisma.auditLog.findMany({
          where: { storeId: BigInt(storeId), entityType: 'AUTH' },
          orderBy: { createdAt: 'desc' },
          take: 8,
        }),
        this.prisma.storeSettings.findUnique({
          where: { id: BigInt(storeId) },
          select: { subscriptionPlan: true, monthlyRent: true, planExpiresAt: true, rentStatus: true },
        }),
      ]);

    const openShifts = openShiftsRaw.map((s) => {
      let cashSales = 0;
      let upiSales = 0;
      let cardSales = 0;
      for (const b of s.bills) {
        for (const p of b.payments) {
          if (p.method === 'CASH') cashSales += p.amount;
          else if (p.method === 'UPI') upiSales += p.amount;
          else if (p.method === 'CARD') cardSales += p.amount;
        }
      }
      const totalSales = round2(s.bills.reduce((sum, b) => sum + b.totalAmount, 0));
      return {
        id: Number(s.id),
        cashierName: s.cashier?.name || 'Staff',
        cashierRole: s.cashier?.role || 'CASHIER',
        openedAt: s.openedAt,
        openingCash: round2(s.openingCash),
        billCount: s.bills.length,
        cashSales: round2(cashSales),
        upiSales: round2(upiSales),
        cardSales: round2(cardSales),
        totalSales,
      };
    });

    const recentClosedShifts = closedShiftsRaw.map((s) => ({
      id: Number(s.id),
      cashierName: s.cashier?.name || 'Staff',
      closedAt: s.closedAt,
      expectedCash: round2(s.expectedCash ?? 0),
      actualCash: round2(s.actualCash ?? 0),
      variance: round2((s.actualCash ?? 0) - (s.expectedCash ?? 0)),
    }));

    const posRevenue = round2(periodBills.reduce((s, b) => s + b.totalAmount, 0));
    const onlineRevenue = round2(periodOrders.reduce((s, o) => s + o.totalAmount, 0));

    return {
      days: safeDays,
      periodSummary: {
        posRevenue,
        posBills: periodBills.length,
        onlineRevenue,
        onlineOrders: periodOrders.length,
        totalRevenue: round2(posRevenue + onlineRevenue),
      },
      openShifts,
      recentClosedShifts,
      voidedBills: voidedBills.map((v) => ({ ...v, id: Number(v.id) })),
      recentLogins: recentLogins.map((l) => ({
        id: Number(l.id),
        action: l.action,
        email: l.entityId,
        createdAt: l.createdAt,
      })),
      subscription: store
        ? {
            plan: store.subscriptionPlan,
            monthlyRent: store.monthlyRent,
            planExpiresAt: store.planExpiresAt,
            rentStatus: store.rentStatus,
          }
        : null,
    };
  }
}
