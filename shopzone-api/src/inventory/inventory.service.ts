import type { Prisma } from '@prisma/client';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { requireStoreId } from '../common/store-context';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import { productsIn } from '../products/product-view';
import { r2 } from '../common/money';
import type { BatchAllocation } from './allocations';
import { AdjustStockDto, CreateBatchDto } from './dto/inventory.dto';

export interface FefoLineRequest {
  productId: number;
  productName: string;
  quantity: number;
}

export interface FefoAllocationResult {
  productId: number;
  costPriceSnapshot: number;
  allocations: BatchAllocation[];
}

interface LockedBatchRow {
  id: bigint;
  batch_number: string;
  /** Raw SQL is not converted by the decimal extension: a DECIMAL arrives as a Prisma.Decimal, so read it with Number(). */
  purchase_rate: Prisma.Decimal;
  available_qty: number;
}

/** Why units move in or out of a batch; stored with the movement. */
export interface StockMove {
  readonly batchId: bigint;
  readonly qtyDelta: number;
  readonly movementType: string;
  readonly referenceType: string;
  readonly referenceId?: bigint | null;
  readonly notes?: string;
  readonly performedBy?: number;
}

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /**
   * Adds units to a batch or takes them out, and records the movement. The quantity changes in one atomic update that
   * also refuses to go below zero, so simultaneous sales, returns and corrections all count. A batch that was sold out
   * becomes sellable again when units come back; an expired or withdrawn batch keeps its status.
   */
  async moveStock(tx: StoreTransaction, move: StockMove): Promise<number> {
    const { count } = await tx.productBatch.updateMany({
      where: {
        id: move.batchId,
        ...(move.qtyDelta < 0 ? { availableQty: { gte: -move.qtyDelta } } : {}),
      },
      data: { availableQty: { increment: move.qtyDelta } },
    });
    const batch = await tx.productBatch.findUnique({
      where: { id: move.batchId },
      select: { productId: true, availableQty: true, status: true },
    });
    if (!batch) throw new NotFoundException(`Batch not found with ID ${move.batchId}`);
    if (count !== 1) {
      throw new BadRequestException(`Cannot reduce below 0 (available: ${batch.availableQty})`);
    }

    const status =
      batch.status === 'ACTIVE' && batch.availableQty === 0
        ? 'DEPLETED'
        : batch.status === 'DEPLETED' && batch.availableQty > 0
          ? 'ACTIVE'
          : batch.status;
    if (status !== batch.status) {
      await tx.productBatch.updateMany({ where: { id: move.batchId }, data: { status } });
    }
    await tx.stockMovement.create({
      data: {
        productId: batch.productId,
        batchId: move.batchId,
        movementType: move.movementType,
        qtyDelta: move.qtyDelta,
        balanceAfter: batch.availableQty,
        referenceType: move.referenceType,
        referenceId: move.referenceId ?? null,
        notes: move.notes?.slice(0, 300) ?? null,
        performedBy: move.performedBy ? BigInt(move.performedBy) : null,
      },
    });
    return batch.availableQty;
  }

  async getAvailableStockMap(productIds?: bigint[]): Promise<Map<number, number>> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const groups = await this.prisma.productBatch.groupBy({
      by: ['productId'],
      where: {
        ...(productIds ? { productId: { in: productIds } } : {}),
        status: 'ACTIVE',
        availableQty: { gt: 0 },
        OR: [{ expiryDate: null }, { expiryDate: { gt: today } }],
      },
      _sum: { availableQty: true },
    });

    const map = new Map<number, number>();
    for (const g of groups) {
      map.set(Number(g.productId), g._sum.availableQty ?? 0);
    }
    return map;
  }

  async getAvailableStock(productId: number): Promise<number> {
    const map = await this.getAvailableStockMap([BigInt(productId)]);
    return map.get(productId) ?? 0;
  }

  /**
   * Allocates stock across active non-expired batches using FEFO + row-level FOR UPDATE locking. Lines for the same
   * product are allocated together, so the result has every batch used for that product (share it with `takeFrom`).
   */
  async allocateFefo(
    tx: StoreTransaction,
    items: FefoLineRequest[],
    orderId: bigint,
    performedBy?: number,
    context?: { movementType?: string; referenceType?: string },
  ): Promise<Map<number, FefoAllocationResult>> {
    const wanted = new Map<number, FefoLineRequest>();
    for (const item of items) {
      const seen = wanted.get(item.productId);
      wanted.set(item.productId, seen ? { ...seen, quantity: seen.quantity + item.quantity } : item);
    }
    const sorted = [...wanted.values()].sort((a, b) => a.productId - b.productId);
    const results = new Map<number, FefoAllocationResult>();

    // Raw SQL is not rewritten by the scoped client, so the store filter is written out here.
    const storeId = requireStoreId('allocateFefo');
    for (const item of sorted) {
      const batches = await tx.$queryRaw<LockedBatchRow[]>`
        SELECT id, batch_number, purchase_rate, available_qty
        FROM product_batches
        WHERE product_id = ${item.productId}
          AND store_id = ${storeId}
          AND status = 'ACTIVE'
          AND available_qty > 0
          AND (expiry_date IS NULL OR expiry_date > CURDATE())
        ORDER BY expiry_date IS NULL ASC, expiry_date ASC, id ASC
        FOR UPDATE
      `;

      const totalAvail = batches.reduce((s, b) => s + Number(b.available_qty), 0);
      if (totalAvail < item.quantity) {
        throw new ConflictException(
          totalAvail === 0
            ? `${item.productName} is currently out of stock`
            : `Insufficient stock for ${item.productName}: only ${totalAvail} left`,
        );
      }

      let remaining = item.quantity;
      let totalCost = 0;
      const allocations: FefoAllocationResult['allocations'] = [];

      for (const batch of batches) {
        if (remaining <= 0) break;
        const avail = Number(batch.available_qty);
        const take = Math.min(remaining, avail);
        const nextAvail = avail - take;

        await tx.productBatch.update({
          where: { id: batch.id },
          data: {
            availableQty: nextAvail,
            status: nextAvail === 0 ? 'DEPLETED' : 'ACTIVE',
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: BigInt(item.productId),
            batchId: batch.id,
            movementType: context?.movementType ?? 'ONLINE_SALE',
            qtyDelta: -take,
            balanceAfter: nextAvail,
            referenceType: context?.referenceType ?? 'ORDER',
            referenceId: orderId,
            notes: `FEFO allocation from batch ${batch.batch_number}`,
            performedBy: performedBy ? BigInt(performedBy) : null,
          },
        });

        allocations.push({
          batchId: batch.id,
          quantity: take,
          unitCost: Number(batch.purchase_rate),
        });
        totalCost += take * Number(batch.purchase_rate);
        remaining -= take;
      }

      results.set(item.productId, {
        productId: item.productId,
        costPriceSnapshot: r2(totalCost / item.quantity),
        allocations,
      });
    }

    return results;
  }

  /**
   * Restores exact batch quantities when an order is cancelled.
   */
  async restoreOrderStock(
    tx: StoreTransaction,
    orderId: bigint,
    performedBy?: number,
  ): Promise<void> {
    const orderItems = await tx.orderItem.findMany({
      where: { orderId },
      include: { batchAllocations: true },
    });

    for (const item of orderItems) {
      for (const alloc of item.batchAllocations) {
        await this.moveStock(tx, {
          batchId: alloc.batchId,
          qtyDelta: alloc.quantity,
          movementType: 'ORDER_CANCEL_RESTORE',
          referenceType: 'ORDER',
          referenceId: orderId,
          notes: `Restored from cancelled order #${orderId}`,
          performedBy,
        });
      }
    }
  }

  listBatches(productId?: number, status?: string, storeId = 1) {
    return this.prisma.productBatch.findMany({
      where: {
        storeId: BigInt(storeId),
        ...(productId ? { productId: BigInt(productId) } : {}),
        ...(status ? { status: status.toUpperCase() } : {}),
      },
      include: { product: { select: { id: true, name: true, sku: true, unit: true } } },
      orderBy: [{ expiryDate: 'asc' }, { id: 'desc' }],
    });
  }

  async addBatch(dto: CreateBatchDto, performedBy?: number) {
    const product = await this.prisma.product.findFirst({
      where: { id: dto.productId, active: true },
    });
    if (!product) throw new NotFoundException(`Product not found with ID ${dto.productId}`);

    const batchNumber = dto.batchNumber.trim().toUpperCase();
    const existing = await this.prisma.productBatch.findFirst({
      where: { productId: product.id, batchNumber },
    });
    if (existing) {
      throw new ConflictException(`Batch ${batchNumber} already exists for ${product.name}`);
    }

    return this.prisma.$transaction(async (tx) => {
      const batch = await tx.productBatch.create({
        data: {
          storeId: product.storeId,
          productId: product.id,
          batchNumber,
          mfgDate: dto.mfgDate ? new Date(dto.mfgDate) : null,
          expiryDate: dto.expiryDate ? new Date(dto.expiryDate) : null,
          rackLocation: dto.rackLocation?.trim() || null,
          purchaseRate: dto.purchaseRate,
          mrp: dto.mrp,
          sellingPrice: dto.sellingPrice,
          initialQty: dto.quantity,
          availableQty: dto.quantity,
          status: 'ACTIVE',
        },
        include: { product: { select: { id: true, name: true, sku: true, unit: true } } },
      });

      await tx.stockMovement.create({
        data: {
          productId: product.id,
          batchId: batch.id,
          movementType: 'PURCHASE_IN',
          qtyDelta: dto.quantity,
          balanceAfter: dto.quantity,
          referenceType: 'ADJUSTMENT',
          notes: `Added batch ${batchNumber}`,
          performedBy: performedBy ? BigInt(performedBy) : null,
        },
      });

      return batch;
    });
  }

  async adjustStock(dto: AdjustStockDto, performedBy?: number, storeId = 1) {
    const batch = await this.prisma.productBatch.findUnique({ where: { id: dto.batchId } });
    if (!batch) throw new NotFoundException(`Batch not found with ID ${dto.batchId}`);
    if (Number(batch.storeId ?? 1) !== storeId) {
      throw new ForbiddenException('Access denied: batch belongs to another store');
    }

    return this.prisma.$transaction(async (tx) => {
      const nextAvail = await this.moveStock(tx, {
        batchId: batch.id,
        qtyDelta: dto.qtyDelta,
        movementType: dto.movementType?.trim() || 'MANUAL_ADJUSTMENT',
        referenceType: 'ADJUSTMENT',
        notes: dto.notes.trim(),
        performedBy,
      });
      const updated = await tx.productBatch.findUniqueOrThrow({
        where: { id: batch.id },
        include: { product: { select: { id: true, name: true, sku: true, unit: true } } },
      });

      await this.audit?.log({
        actorId: performedBy ?? null,
        action: 'STOCK_ADJUST',
        entityType: 'PRODUCT_BATCH',
        entityId: batch.id,
        before: { availableQty: nextAvail - dto.qtyDelta, status: batch.status },
        after: { availableQty: nextAvail, status: updated.status, qtyDelta: dto.qtyDelta, notes: dto.notes.trim() },
      });
      return updated;
    });
  }

  listMovements(productId?: number, storeId = 1) {
    return this.prisma.stockMovement.findMany({
      where: {
        product: { storeId: BigInt(storeId) },
        ...(productId ? { productId: BigInt(productId) } : {}),
      },
      include: {
        product: { select: { id: true, name: true, sku: true } },
        batch: { select: { id: true, batchNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  /** Low stock leaves out switched-off products (nobody reorders them); expiring batches keep them, the goods are still there. */
  async getAlerts(storeId = 1) {
    const products = await this.prisma.product.findMany({
      where: { ...productsIn('in-use'), storeId: BigInt(storeId) },
    });
    const stockMap = await this.getAvailableStockMap(products.map((p) => p.id));

    const lowStock = products
      .map((p) => ({
        id: p.id,
        name: p.name,
        sku: p.sku,
        reorderLevel: p.reorderLevel,
        availableStock: stockMap.get(Number(p.id)) ?? 0,
      }))
      .filter((p) => p.availableStock <= p.reorderLevel);

    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);

    const expiringSoon = await this.prisma.productBatch.findMany({
      where: {
        storeId: BigInt(storeId),
        status: 'ACTIVE',
        availableQty: { gt: 0 },
        expiryDate: { not: null, lte: in30Days },
      },
      include: { product: { select: { id: true, name: true, sku: true } } },
      orderBy: { expiryDate: 'asc' },
    });

    return { lowStock, expiringSoon };
  }
}
