import { BadRequestException, Injectable } from '@nestjs/common';
import { istMonth, istMonthRange } from '../common/document-numbers';
import { PrismaService } from '../prisma/prisma.service';
import { r2 as round2 } from '../common/money';

const MS_PER_DAY = 1000 * 60 * 60 * 24;

/** Profit, GST, balance sheet and ledger. Approved returns come off profit and GST alike (see `approvedReturns`). */
@Injectable()
export class FinancialReportsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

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
}
