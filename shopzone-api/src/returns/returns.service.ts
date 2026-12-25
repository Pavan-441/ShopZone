import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { postCustomerLedger } from '../common/customer-ledger';
import {
  formatDocumentNumber,
  nextDocumentNumber,
  nextFyDocumentNumber,
} from '../common/document-numbers';
import { Role } from '../common/enums/role.enum';
import { r2, sumBy } from '../common/money';
import { requireStoreId } from '../common/store-context';
import { takeFrom, withoutReturned } from '../inventory/allocations';
import { InventoryService } from '../inventory/inventory.service';
import { KHATA_METHOD } from '../orders/upi-payment';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import {
  CreateReturnDto,
  CreateReturnItemDto,
  ReviewReturnDto,
} from './dto/returns.dto';

const PRODUCT_LINE = {
  include: {
    product: { select: { id: true, name: true, sku: true, imageUrl: true } },
    batch: { select: { id: true, batchNumber: true } },
  },
} as const;

const CUSTOMER_VIEW = {
  items: PRODUCT_LINE,
  order: { select: { id: true, orderNumber: true, paymentMethod: true } },
  posBill: { select: { id: true, billNumber: true } },
} as const;

const STAFF_VIEW = {
  ...CUSTOMER_VIEW,
  user: { select: { id: true, name: true, email: true } },
} as const;

/**
 * Returns of delivered online orders.
 *
 *   REQUESTED -> REJECTED
 *   REQUESTED -> APPROVED   goods inspected, stock and credit note done; a refund may still be owed (`refundStatus` PENDING)
 *   REQUESTED or APPROVED -> COMPLETED   the refund has been paid, or the replacement handed over
 */
@Injectable()
export class ReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
  ) {}

  async createForOrder(
    orderId: number,
    caller: AuthUser,
    dto: CreateReturnDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const order = await this.lockOrder(tx, orderId);
      if (
        Number(order.userId) !== caller.id &&
        caller.role !== Role.ADMIN &&
        caller.role !== Role.MANAGER
      ) {
        throw new ForbiddenException(
          'You can only request returns for your own orders',
        );
      }
      if (order.orderStatus !== 'DELIVERED') {
        throw new BadRequestException(
          'Returns can only be requested for DELIVERED orders',
        );
      }
      const paidByKhata = order.paymentMethod.toUpperCase() === KHATA_METHOD;
      const resolution =
        dto.resolution ?? (paidByKhata ? 'REFUND_KHATA' : 'REFUND_ORIGINAL');
      this.assertResolution(resolution, paidByKhata);

      const items = this.returnableItems(order, dto.items);
      const returnNumber = formatDocumentNumber(
        'RMA',
        new Date().getFullYear(),
        await nextDocumentNumber(tx, Number(order.storeId), 'RETURN'),
      );
      return tx.returnRequest.create({
        data: {
          returnNumber,
          orderId: order.id,
          userId: order.userId,
          status: 'REQUESTED',
          reason: dto.reason.trim(),
          resolution,
          refundAmount: sumBy(items, (i) => i.refundLineAmount),
          items: { create: items },
        },
        include: CUSTOMER_VIEW,
      });
    });
  }

  findMy(userId: number) {
    return this.prisma.returnRequest.findMany({
      where: { userId: BigInt(userId) },
      include: CUSTOMER_VIEW,
      orderBy: { createdAt: 'desc' },
    });
  }

  findAll(status?: string, storeId = 1) {
    return this.prisma.returnRequest.findMany({
      where: {
        storeId: BigInt(storeId),
        ...(status ? { status } : {}),
      },
      include: STAFF_VIEW,
      orderBy: { createdAt: 'desc' },
    });
  }

  async review(id: number, reviewerId: number, dto: ReviewReturnDto) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.returnRequest.findUnique({
        where: { id: BigInt(id) },
        include: { items: true, order: { select: { paymentMethod: true } } },
      });
      if (!existing)
        throw new NotFoundException(`Return request #${id} not found`);

      if (existing.status === 'APPROVED' && dto.status === 'COMPLETED') {
        await this.claim(tx, existing.id, 'APPROVED', {
          status: 'COMPLETED',
          ...(existing.refundStatus === 'PENDING'
            ? { refundStatus: 'DONE' }
            : {}),
        });
        return this.staffView(tx, existing.id);
      }
      if (existing.status !== 'REQUESTED') {
        throw new ConflictException(
          `Return request #${id} has already been reviewed (${existing.status})`,
        );
      }

      const reviewed = {
        status: dto.status,
        reviewedBy: BigInt(reviewerId),
        resolvedAt: new Date(),
      };
      if (dto.status === 'REJECTED') {
        await this.claim(tx, existing.id, 'REQUESTED', reviewed);
        return this.staffView(tx, existing.id);
      }

      const resolution = dto.resolution ?? existing.resolution;
      this.assertResolution(
        resolution,
        existing.order?.paymentMethod.toUpperCase() === KHATA_METHOD,
      );
      this.assertOwnItems(existing, dto);
      // Won before anything moves, so two reviews at once cannot credit or restock twice.
      await this.claim(tx, existing.id, 'REQUESTED', {
        ...reviewed,
        resolution,
        refundStatus: this.refundStatus(resolution, dto.status),
      });
      await this.receiveGoods(tx, existing, dto, reviewerId);
      if (resolution === 'REPLACEMENT') {
        await this.sendReplacement(tx, existing, reviewerId);
      } else if (existing.refundAmount > 0) {
        await this.issueCreditNote(tx, existing, resolution, reviewerId);
      }
      return this.staffView(tx, existing.id);
    });
  }

  private staffView(tx: StoreTransaction, id: bigint) {
    return tx.returnRequest.findUniqueOrThrow({
      where: { id },
      include: STAFF_VIEW,
    });
  }

  /** Khata is a counter feature: only an old order that was itself put on khata can be credited back to it. */
  private assertResolution(resolution: string, paidByKhata: boolean): void {
    if (resolution === 'REFUND_KHATA' && !paidByKhata) {
      throw new BadRequestException(
        'Online orders are refunded to the original payment or replaced, not credited to khata',
      );
    }
    if (resolution === 'REFUND_ORIGINAL' && paidByKhata) {
      throw new BadRequestException(
        'This order was put on khata, so its refund is a khata credit',
      );
    }
  }

  private refundStatus(resolution: string, status: string): string {
    if (resolution === 'REPLACEMENT') return 'NONE';
    return resolution === 'REFUND_KHATA' || status === 'COMPLETED'
      ? 'DONE'
      : 'PENDING';
  }

  private async claim(
    tx: StoreTransaction,
    id: bigint,
    from: string,
    data: {
      status: string;
      reviewedBy?: bigint;
      resolvedAt?: Date;
      resolution?: string;
      refundStatus?: string;
    },
  ): Promise<void> {
    const { count } = await tx.returnRequest.updateMany({
      where: { id, status: from },
      data,
    });
    if (count !== 1)
      throw new ConflictException(
        'This return was just reviewed by someone else',
      );
  }

  /** Locks the order, so two return requests for it cannot both count the same units as still returnable. */
  private async lockOrder(tx: StoreTransaction, orderId: number) {
    const storeId = requireStoreId('return request');
    // Raw SQL is not rewritten by the scoped client, so the store filter is written out here.
    const rows = await tx.$queryRaw<Array<{ id: bigint }>>`
      SELECT id FROM orders WHERE id = ${orderId} AND store_id = ${storeId} FOR UPDATE`;
    if (rows.length === 0)
      throw new NotFoundException(`Order #${orderId} not found`);
    return tx.order.findUniqueOrThrow({
      where: { id: BigInt(orderId) },
      include: {
        orderItems: {
          include: { batchAllocations: { orderBy: { id: 'asc' } } },
        },
        returnRequests: {
          where: { status: { not: 'REJECTED' } },
          include: { items: true },
        },
      },
    });
  }

  /**
   * The rows a request creates: one per product and batch, never more than what was ordered minus what is already in
   * another open or approved return. The last units of a line refund whatever is left of it, so partial returns always
   * add up to exactly the line's price.
   */
  private returnableItems(
    order: LockedOrder,
    requested: readonly CreateReturnItemDto[],
  ) {
    const earlier = order.returnRequests.flatMap((r) => r.items);
    const planned: PlannedReturn[] = [];
    for (const item of requested) {
      const line = order.orderItems.find(
        (oi) => Number(oi.productId) === item.productId,
      );
      if (!line) {
        throw new BadRequestException(
          `Product #${item.productId} is not part of Order #${order.id}`,
        );
      }
      const taken = [...earlier, ...planned].filter(
        (r) => r.productId === line.productId,
      );
      const left = line.quantity - taken.reduce((sum, r) => sum + r.qty, 0);
      if (item.qty > left) {
        throw new BadRequestException(
          `Return qty (${item.qty}) exceeds what can still be returned (${Math.max(0, left)} of ${line.quantity}) for ${line.productName}`,
        );
      }

      const byBatch = new Map<bigint, number>();
      for (const r of taken) {
        if (r.batchId)
          byBatch.set(r.batchId, (byBatch.get(r.batchId) ?? 0) + r.qty);
      }
      const pool = withoutReturned(line.batchAllocations, byBatch).filter(
        (part) => !item.batchId || part.batchId === BigInt(item.batchId),
      );
      const { taken: parts } = takeFrom(pool, item.qty);
      const covered = parts.reduce((sum, part) => sum + part.quantity, 0);
      if (item.batchId && covered < item.qty) {
        throw new NotFoundException(
          `Batch #${item.batchId} not found for that many units of product #${item.productId}`,
        );
      }

      const refundedBefore = sumBy(taken, (r) => r.refundLineAmount);
      const refund =
        item.qty === left
          ? r2(line.subtotal - refundedBefore)
          : r2((line.subtotal / line.quantity) * item.qty);
      const condition = item.condition ?? 'SEALED_RESELLABLE';
      // Orders from before batches were tracked have no allocations; their units come back without a batch.
      const rows: Array<{ batchId: bigint | null; qty: number }> = [
        ...parts.map((part) => ({
          batchId: part.batchId,
          qty: part.quantity,
        })),
        ...(covered < item.qty
          ? [{ batchId: null, qty: item.qty - covered }]
          : []),
      ];
      let unassigned = refund;
      rows.forEach((row, idx) => {
        const share =
          idx === rows.length - 1
            ? unassigned
            : r2((refund * row.qty) / item.qty);
        unassigned = r2(unassigned - share);
        planned.push({
          productId: line.productId,
          ...row,
          condition,
          refundLineAmount: share,
        });
      });
    }
    return planned;
  }

  /** Every condition override must name one of this return's own items. */
  private assertOwnItems(
    existing: { id: bigint; items: ReadonlyArray<ReturnLine> },
    dto: ReviewReturnDto,
  ): void {
    for (const override of dto.items ?? []) {
      if (!existing.items.some((item) => matches(override, item))) {
        throw new BadRequestException(
          `Item ${override.id ?? override.productId ?? ''} is not part of return #${existing.id}`,
        );
      }
    }
  }

  /** Sealed goods go back to the batch they were sold from; damaged or expired goods are only recorded as written off. */
  private async receiveGoods(
    tx: StoreTransaction,
    existing: ReviewedReturn,
    dto: ReviewReturnDto,
    reviewerId: number,
  ): Promise<void> {
    for (const item of existing.items) {
      const condition =
        dto.items?.find((o) => matches(o, item))?.condition ?? item.condition;
      if (condition !== item.condition) {
        await tx.returnItem.updateMany({
          where: { id: item.id },
          data: { condition },
        });
      }
      const note = dto.notes?.trim();
      if (condition === 'SEALED_RESELLABLE') {
        if (!item.batchId) continue;
        await this.inventory.moveStock(tx, {
          batchId: item.batchId,
          qtyDelta: item.qty,
          movementType: 'CUSTOMER_RETURN',
          referenceType: 'RETURN_REQUEST',
          referenceId: existing.id,
          notes: note || `Customer return ${existing.returnNumber}`,
          performedBy: reviewerId,
        });
        continue;
      }
      const batch = item.batchId
        ? await tx.productBatch.findUnique({
            where: { id: item.batchId },
            select: { availableQty: true },
          })
        : null;
      await tx.stockMovement.create({
        data: {
          productId: item.productId,
          batchId: item.batchId,
          movementType: 'DAMAGE_EXPIRED_WRITEOFF',
          qtyDelta: 0,
          balanceAfter: batch?.availableQty ?? 0,
          referenceType: 'RETURN_REQUEST',
          referenceId: existing.id,
          notes:
            note ||
            `Return ${existing.returnNumber} write-off (${condition}, ${item.qty} units)`,
          performedBy: BigInt(reviewerId),
        },
      });
    }
  }

  private async sendReplacement(
    tx: StoreTransaction,
    existing: ReviewedReturn,
    reviewerId: number,
  ): Promise<void> {
    const products = await tx.product.findMany({
      where: { id: { in: existing.items.map((i) => i.productId) } },
      select: { id: true, name: true },
    });
    const names = new Map(products.map((p) => [p.id, p.name]));
    await this.inventory.allocateFefo(
      tx,
      existing.items.map((item) => ({
        productId: Number(item.productId),
        productName: names.get(item.productId) ?? `Product #${item.productId}`,
        quantity: item.qty,
      })),
      existing.id,
      reviewerId,
      { movementType: 'REPLACEMENT_OUT', referenceType: 'RETURN_REQUEST' },
    );
  }

  /** Every refund gets a GST credit note, whichever way the money goes back. */
  private async issueCreditNote(
    tx: StoreTransaction,
    existing: ReviewedReturn,
    resolution: string,
    reviewerId: number,
  ): Promise<void> {
    const creditNoteNo = await nextFyDocumentNumber(
      tx,
      Number(existing.storeId),
      'CREDIT_NOTE',
      'CN',
    );
    await tx.returnRequest.updateMany({
      where: { id: existing.id },
      data: { creditNoteNo },
    });
    if (resolution !== 'REFUND_KHATA') return;
    await postCustomerLedger(tx, {
      customerId: existing.userId,
      entryType: 'CREDIT',
      amount: existing.refundAmount,
      paymentMode: KHATA_METHOD,
      referenceType: 'RETURN_CREDIT_NOTE',
      referenceId: existing.id,
      notes: `${creditNoteNo} for ${existing.returnNumber}`,
      createdBy: reviewerId,
    });
  }
}

type LockedOrder = Awaited<ReturnType<ReturnsService['lockOrder']>>;

interface PlannedReturn {
  readonly productId: bigint;
  readonly batchId: bigint | null;
  readonly qty: number;
  readonly condition: string;
  readonly refundLineAmount: number;
}

interface ReturnLine extends PlannedReturn {
  readonly id: bigint;
}

interface ReviewedReturn {
  readonly id: bigint;
  readonly storeId: bigint;
  readonly returnNumber: string;
  readonly userId: bigint;
  readonly refundAmount: number;
  readonly items: ReadonlyArray<ReturnLine>;
}

const matches = (
  override: { readonly id?: number; readonly productId?: number },
  item: ReturnLine,
): boolean =>
  override.id !== undefined
    ? BigInt(override.id) === item.id
    : override.productId !== undefined &&
      BigInt(override.productId) === item.productId;
