import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { r2 as round2 } from '../common/money';

/** The figures on the owner's home screen. */
@Injectable()
export class OwnerOverviewService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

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
