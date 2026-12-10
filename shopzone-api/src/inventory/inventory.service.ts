import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { requireStoreId } from '../common/store-context';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import { AdjustStockDto, CreateBatchDto } from './dto/inventory.dto';

export interface FefoLineRequest {
  productId: number;
  productName: string;
  quantity: number;
}

export interface FefoAllocationResult {
  productId: number;
  costPriceSnapshot: number;
  allocations: Array<{ batchId: bigint; quantity: number; unitCost: number }>;
}

interface LockedBatchRow {
  id: bigint;
  batch_number: string;
  purchase_rate: number;
  available_qty: number;
}

@Injectable()
export class InventoryService implements OnModuleInit {
  private readonly logger = new Logger(InventoryService.name);

  constructor(
    private readonly prisma: PrismaService,
    // Start-up maintenance below runs across every store, outside any request.
    private readonly platform: PlatformPrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /**
   * Backfills SKU/MRP and seeds an OPENING batch (50 units) for existing products without batches.
   * Runs once at start-up across all stores, so it uses the platform client.
   */
  async onModuleInit(): Promise<void> {
    try {
      const products = await this.platform.product.findMany({
        where: { active: true },
        include: { _count: { select: { batches: true } } },
      });

      for (const p of products) {
        if (!p.sku || p.mrp == null) {
          await this.platform.product.update({
            where: { id: p.id },
            data: {
              ...(p.sku ? {} : { sku: `SZ-${p.id}` }),
              ...(p.mrp == null ? { mrp: p.price } : {}),
            },
          });
        }
        if (p._count.batches === 0) {
          const purchaseRate = Math.round(p.price * 0.75 * 100) / 100;
          const batch = await this.platform.productBatch.create({
            data: {
              productId: p.id,
              storeId: p.storeId,
              batchNumber: 'OPENING',
              purchaseRate,
              mrp: p.mrp ?? p.price,
              sellingPrice: p.price,
              initialQty: 50,
              availableQty: 50,
              status: 'ACTIVE',
            },
          });
          await this.platform.stockMovement.create({
            data: {
              storeId: p.storeId,
              productId: p.id,
              batchId: batch.id,
              movementType: 'OPENING',
              qtyDelta: 50,
              balanceAfter: 50,
              referenceType: 'ADJUSTMENT',
              notes: 'Initial opening stock migration',
            },
          });
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Skipping inventory seed (DB unavailable at startup): ${msg}`);
    }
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
   * Allocates stock across active non-expired batches using FEFO + row-level FOR UPDATE locking.
   */
  async allocateFefo(
    tx: StoreTransaction,
    items: FefoLineRequest[],
    orderId: bigint,
    performedBy?: number,
    context?: { movementType?: string; referenceType?: string },
  ): Promise<Map<number, FefoAllocationResult>> {
    const sorted = [...items].sort((a, b) => a.productId - b.productId);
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
        costPriceSnapshot: Math.round((totalCost / item.quantity) * 100) / 100,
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
        const batch = await tx.productBatch.findUnique({ where: { id: alloc.batchId } });
        if (!batch) continue;

        const nextAvail = batch.availableQty + alloc.quantity;
        await tx.productBatch.update({
          where: { id: batch.id },
          data: {
            availableQty: nextAvail,
            status: batch.status === 'DEPLETED' ? 'ACTIVE' : batch.status,
          },
        });

        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            batchId: batch.id,
            movementType: 'ORDER_CANCEL_RESTORE',
            qtyDelta: alloc.quantity,
            balanceAfter: nextAvail,
            referenceType: 'ORDER',
            referenceId: orderId,
            notes: `Restored from cancelled order #${orderId}`,
            performedBy: performedBy ? BigInt(performedBy) : null,
          },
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

  async adjustStock(dto: AdjustStockDto, performedBy?: number) {
    const batch = await this.prisma.productBatch.findUnique({ where: { id: dto.batchId } });
    if (!batch) throw new NotFoundException(`Batch not found with ID ${dto.batchId}`);

    const nextAvail = batch.availableQty + dto.qtyDelta;
    if (nextAvail < 0) {
      throw new BadRequestException(`Cannot reduce below 0 (available: ${batch.availableQty})`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.productBatch.update({
        where: { id: batch.id },
        data: {
          availableQty: nextAvail,
          status: nextAvail === 0 ? 'DEPLETED' : 'ACTIVE',
        },
        include: { product: { select: { id: true, name: true, sku: true, unit: true } } },
      });

      await tx.stockMovement.create({
        data: {
          productId: batch.productId,
          batchId: batch.id,
          movementType: dto.movementType || 'MANUAL_ADJUSTMENT',
          qtyDelta: dto.qtyDelta,
          balanceAfter: nextAvail,
          referenceType: 'ADJUSTMENT',
          notes: dto.notes.trim(),
          performedBy: performedBy ? BigInt(performedBy) : null,
        },
      });

      const result = updated;

      await this.audit?.log({
        actorId: performedBy ?? null,
        action: 'STOCK_ADJUST',
        entityType: 'PRODUCT_BATCH',
        entityId: batch.id,
        before: { availableQty: batch.availableQty, status: batch.status },
        after: { availableQty: nextAvail, status: updated.status, qtyDelta: dto.qtyDelta, notes: dto.notes.trim() },
      });

      return result;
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

  async getAlerts(storeId = 1) {
    const products = await this.prisma.product.findMany({
      where: { active: true, storeId: BigInt(storeId) },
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
