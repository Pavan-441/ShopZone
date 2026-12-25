import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { productsIn } from '../products/product-view';
import { PurchasesService } from '../purchases/purchases.service';
import { field, parseJson } from '../settings/module-flags';
import { CreateDraftPoDto } from './dto/analytics.dto';
import { r2 as round2 } from '../common/money';
import { clearancePrice as clearancePriceOf } from '../promos/line-offers';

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

/** What to do about stock: mark down what expires soon, and reorder what runs low. */
@Injectable()
export class StockInsightsService {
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
        product: productsIn('online'),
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
      where: { ...productsIn('in-use'), storeId: BigInt(storeId) },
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
}
