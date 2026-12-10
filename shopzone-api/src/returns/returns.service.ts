import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReturnDto, ReviewReturnDto } from './dto/returns.dto';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

@Injectable()
export class ReturnsService {
  constructor(private readonly prisma: PrismaService) {}

  async createForOrder(orderId: number, caller: AuthUser, dto: CreateReturnDto) {
    const order = await this.prisma.order.findUnique({
      where: { id: BigInt(orderId) },
      include: {
        orderItems: {
          include: { batchAllocations: true },
        },
      },
    });
    if (!order) {
      throw new NotFoundException(`Order #${orderId} not found`);
    }
    if (Number(order.userId) !== caller.id && caller.role !== Role.ADMIN && caller.role !== Role.MANAGER) {
      throw new ForbiddenException('You can only request returns for your own orders');
    }
    if (order.orderStatus !== 'DELIVERED') {
      throw new BadRequestException('Returns can only be requested for DELIVERED orders');
    }

    // A batch named in the request must be a batch of that product in this store.
    for (const item of dto.items) {
      if (!item.batchId) continue;
      const known = await this.prisma.productBatch.count({ where: { id: BigInt(item.batchId), productId: BigInt(item.productId) } });
      if (known === 0) throw new NotFoundException(`Batch #${item.batchId} not found for product #${item.productId}`);
    }

    const orderItemMap = new Map(order.orderItems.map((oi) => [Number(oi.productId), oi]));
    let refundAmount = 0;

    const preparedItems = dto.items.map((item) => {
      const orderItem = orderItemMap.get(item.productId);
      if (!orderItem) {
        throw new BadRequestException(`Product #${item.productId} is not part of Order #${orderId}`);
      }
      if (item.qty > orderItem.quantity) {
        throw new BadRequestException(
          `Return qty (${item.qty}) exceeds ordered qty (${orderItem.quantity}) for ${orderItem.productName}`,
        );
      }
      const unitRefund = orderItem.quantity > 0 ? orderItem.subtotal / orderItem.quantity : 0;
      const refundLineAmount = r2(unitRefund * item.qty);
      refundAmount = r2(refundAmount + refundLineAmount);

      const resolvedBatchId = item.batchId
        ? BigInt(item.batchId)
        : orderItem.batchAllocations[0]?.batchId ?? null;

      return {
        productId: BigInt(item.productId),
        batchId: resolvedBatchId,
        qty: item.qty,
        condition: item.condition || 'SEALED_RESELLABLE',
        refundLineAmount,
      };
    });

    const year = new Date().getFullYear();
    const count = await this.prisma.returnRequest.count();
    const returnNumber = `RMA-${year}-${String(count + 1).padStart(5, '0')}`;

    return this.prisma.returnRequest.create({
      data: {
        storeId: order.storeId,
        returnNumber,
        orderId: order.id,
        userId: order.userId,
        status: 'REQUESTED',
        reason: dto.reason.trim(),
        resolution: dto.resolution || 'REFUND_KHATA',
        refundAmount,
        items: {
          create: preparedItems,
        },
      },
      include: {
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, imageUrl: true } },
            batch: { select: { id: true, batchNumber: true } },
          },
        },
        order: { select: { id: true, orderNumber: true } },
      },
    });
  }

  findMy(userId: number) {
    return this.prisma.returnRequest.findMany({
      where: { userId: BigInt(userId) },
      include: {
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, imageUrl: true } },
            batch: { select: { id: true, batchNumber: true } },
          },
        },
        order: { select: { id: true, orderNumber: true } },
        posBill: { select: { id: true, billNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  findAll(status?: string, storeId = 1) {
    return this.prisma.returnRequest.findMany({
      where: {
        storeId: BigInt(storeId),
        ...(status ? { status } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        items: {
          include: {
            product: { select: { id: true, name: true, sku: true, imageUrl: true } },
            batch: { select: { id: true, batchNumber: true } },
          },
        },
        order: { select: { id: true, orderNumber: true } },
        posBill: { select: { id: true, billNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async review(id: number, reviewerId: number, dto: ReviewReturnDto) {
    const existing = await this.prisma.returnRequest.findUnique({
      where: { id: BigInt(id) },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException(`Return request #${id} not found`);
    }
    if (existing.status !== 'REQUESTED') {
      throw new ConflictException(`Return request #${id} has already been reviewed (${existing.status})`);
    }

    const targetStatus = dto.status.toUpperCase();
    if (targetStatus === 'REJECTED') {
      return this.prisma.returnRequest.update({
        where: { id: existing.id },
        data: {
          status: 'REJECTED',
          reviewedBy: BigInt(reviewerId),
          resolvedAt: new Date(),
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
          items: {
            include: {
              product: { select: { id: true, name: true, sku: true, imageUrl: true } },
              batch: { select: { id: true, batchNumber: true } },
            },
          },
          order: { select: { id: true, orderNumber: true } },
        },
      });
    }

    // Every condition override must name one of this return's own items.
    for (const override of dto.items ?? []) {
      const known = existing.items.some(
        (item) =>
          (override.id && BigInt(override.id) === item.id) || (override.productId && BigInt(override.productId) === item.productId),
      );
      if (!known) throw new BadRequestException(`Item ${override.id ?? override.productId ?? ''} is not part of return #${existing.id}`);
    }

    const resolution = (dto.resolution || existing.resolution || 'REFUND_KHATA').toUpperCase();

    return this.prisma.$transaction(async (tx) => {
      for (const item of existing.items) {
        const override = dto.items?.find(
          (o) => (o.id && BigInt(o.id) === item.id) || (o.productId && BigInt(o.productId) === item.productId),
        );
        const condition = (override?.condition || item.condition || 'SEALED_RESELLABLE').toUpperCase();

        if (override && condition !== item.condition) {
          await tx.returnItem.update({
            where: { id: item.id },
            data: { condition },
          });
        }

        if (condition === 'SEALED_RESELLABLE' && item.batchId) {
          const batch = await tx.productBatch.findUnique({ where: { id: item.batchId } });
          if (batch) {
            const nextAvail = batch.availableQty + item.qty;
            await tx.productBatch.update({
              where: { id: batch.id },
              data: { availableQty: nextAvail, status: 'ACTIVE' },
            });
            await tx.stockMovement.create({
              data: {
                productId: item.productId,
                batchId: batch.id,
                movementType: 'CUSTOMER_RETURN',
                qtyDelta: item.qty,
                balanceAfter: nextAvail,
                referenceType: 'RETURN_REQUEST',
                referenceId: existing.id,
                notes: dto.notes?.trim() || `Customer return ${existing.returnNumber} (SEALED_RESELLABLE)`,
                performedBy: BigInt(reviewerId),
              },
            });
          }
        } else if (condition === 'DAMAGED' || condition === 'EXPIRED') {
          let balanceAfter = 0;
          if (item.batchId) {
            const batch = await tx.productBatch.findUnique({ where: { id: item.batchId } });
            balanceAfter = batch?.availableQty ?? 0;
          }
          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              batchId: item.batchId,
              movementType: 'DAMAGE_EXPIRED_WRITEOFF',
              qtyDelta: 0,
              balanceAfter,
              referenceType: 'RETURN_REQUEST',
              referenceId: existing.id,
              notes: dto.notes?.trim() || `Return ${existing.returnNumber} write-off (${condition})`,
              performedBy: BigInt(reviewerId),
            },
          });
        }
      }

      let creditNoteNo: string | null = existing.creditNoteNo;
      if (resolution === 'REFUND_KHATA' && existing.refundAmount > 0) {
        const year = new Date().getFullYear();
        const cnCount = await tx.returnRequest.count({ where: { creditNoteNo: { not: null } } });
        creditNoteNo = `CN-${year}-${String(cnCount + 1).padStart(5, '0')}`;

        const user = await tx.user.findUnique({ where: { id: existing.userId } });
        const nextBalance = r2((user?.currentBalance ?? 0) - existing.refundAmount);

        await tx.user.update({
          where: { id: existing.userId },
          data: { currentBalance: nextBalance },
        });

        await tx.partyLedger.create({
          data: {
            partyType: 'CUSTOMER',
            partyId: existing.userId,
            entryType: 'CREDIT',
            amount: r2(existing.refundAmount),
            balanceAfter: nextBalance,
            paymentMode: 'KHATA',
            referenceType: 'RETURN_CREDIT_NOTE',
            referenceId: existing.id,
            notes: `${creditNoteNo} for ${existing.returnNumber}`,
            createdBy: BigInt(reviewerId),
          },
        });
      }

      return tx.returnRequest.update({
        where: { id: existing.id },
        data: {
          status: targetStatus,
          resolution,
          creditNoteNo,
          reviewedBy: BigInt(reviewerId),
          resolvedAt: new Date(),
        },
        include: {
          user: { select: { id: true, name: true, email: true } },
          items: {
            include: {
              product: { select: { id: true, name: true, sku: true, imageUrl: true } },
              batch: { select: { id: true, batchNumber: true } },
            },
          },
          order: { select: { id: true, orderNumber: true } },
        },
      });
    });
  }
}
