import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as crypto from 'crypto';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { InventoryService } from '../inventory/inventory.service';
import { PaymentsService } from '../payments/payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/order.dto';

const ORDER_INCLUDE = {
  user: { select: { id: true, name: true, email: true } },
  orderItems: { include: { product: true }, orderBy: { id: 'asc' as const } },
};

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly inventory: InventoryService,
  ) {}

  async createOrder(dto: CreateOrderDto, caller: AuthUser) {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== dto.userId) {
      throw new ForbiddenException('Access denied: Cannot place order for another user');
    }

    const digitsOnly = dto.contactPhone.replace(/[^0-9]/g, '');
    if (digitsOnly.length < 10) {
      throw new BadRequestException('Valid contact phone number is required (at least 10 digits)');
    }

    const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!user) throw new NotFoundException(`User not found with id: ${dto.userId}`);

    const cart = await this.prisma.cart.findFirst({
      where: { userId: dto.userId },
      include: { cartItems: { include: { products: true } } },
    });
    const validItems = (cart?.cartItems ?? []).filter((i) => i.productId != null && i.products != null);
    if (!cart || validItems.length === 0) {
      throw new BadRequestException('Cannot place order: Cart is empty');
    }

    const rawMethod = dto.paymentMethod.trim().toUpperCase();
    const isGateway = rawMethod === 'RAZORPAY' || rawMethod === 'PAYMENT_GATEWAY';

    let paymentStatus = 'PENDING';
    let orderStatus = 'PENDING';
    let paymentId: string;
    let razorpayOrderId: string | null = null;

    if (isGateway) {
      const pId = dto.razorpayPaymentId ?? dto.paymentDetails?.razorpayPaymentId ?? dto.paymentId;
      const rzOrderId = dto.razorpayOrderId ?? dto.paymentDetails?.razorpayOrderId;
      const sig = dto.razorpaySignature ?? dto.paymentDetails?.razorpaySignature;

      const verified = this.payments.verifyPayment({
        razorpayOrderId: rzOrderId,
        razorpayPaymentId: pId,
        razorpaySignature: sig,
      });
      if (!verified) {
        throw new BadRequestException('Payment verification failed');
      }

      paymentStatus = 'PAID';
      orderStatus = 'PROCESSING';
      paymentId = pId!;
      razorpayOrderId = rzOrderId ?? null;
    } else {
      paymentId =
        dto.paymentId && dto.paymentId.trim().length > 0
          ? dto.paymentId.trim()
          : `COD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    }

    const totalAmount = validItems.reduce(
      (sum, item) => sum + (item.products?.price ?? 0) * item.quantity,
      0,
    );

    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          userId: user.id,
          totalAmount,
          orderStatus,
          shippingAddress: dto.shippingAddress.trim(),
          contactPhone: dto.contactPhone.trim(),
          paymentMethod: isGateway ? 'RAZORPAY' : 'COD',
          paymentStatus,
          paymentId,
          razorpayOrderId,
        },
      });

      const allocMap = await this.inventory.allocateFefo(
        tx,
        validItems.map((item) => ({
          productId: Number(item.productId!),
          productName: item.products?.name ?? 'Product',
          quantity: item.quantity,
        })),
        order.id,
        caller.id,
      );

      for (const item of validItems) {
        const unitPrice = item.products?.price ?? 0;
        const pid = Number(item.productId!);
        const alloc = allocMap.get(pid);
        const createdItem = await tx.orderItem.create({
          data: {
            orderId: order.id,
            productId: item.productId!,
            productName: item.products?.name ?? 'Unknown Product',
            productPrice: unitPrice,
            productImageUrl: item.products?.imageUrl ?? null,
            quantity: item.quantity,
            subtotal: unitPrice * item.quantity,
            costPriceSnapshot: alloc?.costPriceSnapshot ?? null,
          },
        });
        if (alloc && alloc.allocations.length > 0) {
          await tx.orderItemBatchAllocation.createMany({
            data: alloc.allocations.map((a) => ({
              orderItemId: createdItem.id,
              batchId: a.batchId,
              quantity: a.quantity,
              unitCost: a.unitCost,
            })),
          });
        }
      }

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: ORDER_INCLUDE,
      });
    });
  }

  findByUser(userId: number, caller: AuthUser) {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== userId) {
      throw new ForbiddenException("Access denied: Cannot view another user's orders");
    }
    return this.prisma.order.findMany({
      where: { userId },
      include: ORDER_INCLUDE,
      orderBy: { orderDate: 'desc' },
    });
  }

  async findOne(orderId: number, caller: AuthUser) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      include: ORDER_INCLUDE,
    });
    if (!order) throw new NotFoundException(`Order not found with id: ${orderId}`);

    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== Number(order.userId)) {
      throw new ForbiddenException('Access denied: You do not have permission to view this order');
    }
    return order;
  }

  findAll() {
    return this.prisma.order.findMany({
      include: ORDER_INCLUDE,
      orderBy: { orderDate: 'desc' },
    });
  }

  async updateStatus(orderId: number, newStatus: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException(`Order not found with id: ${orderId}`);

    const currentStatus = (order.orderStatus ?? '').toUpperCase();
    if (currentStatus === 'DELIVERED' || currentStatus === 'CANCELLED') {
      throw new BadRequestException(
        `Order #${orderId} is already ${currentStatus.toLowerCase()} and can no longer be changed`,
      );
    }

    const targetStatus = newStatus.trim().toUpperCase();
    const cancelPatch =
      targetStatus === 'CANCELLED'
        ? {
            cancelledAt: new Date(),
            cancellationReason: order.cancellationReason ?? 'Cancelled by the store',
            ...(order.paymentStatus.toUpperCase() === 'PAID'
              ? { paymentStatus: 'REFUND_PENDING' }
              : {}),
          }
        : {};

    const codPaidPatch =
      targetStatus === 'DELIVERED' && order.paymentMethod.toUpperCase() === 'COD'
        ? { paymentStatus: 'PAID' }
        : {};

    return this.prisma.$transaction(async (tx) => {
      if (targetStatus === 'CANCELLED') {
        await this.inventory.restoreOrderStock(tx, order.id);
      }
      return tx.order.update({
        where: { id: orderId },
        data: {
          orderStatus: targetStatus,
          ...cancelPatch,
          ...codPaidPatch,
        },
        include: ORDER_INCLUDE,
      });
    });
  }

  async cancelOrder(orderId: number, caller: AuthUser, reason?: string) {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException(`Order not found with id: ${orderId}`);

    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== Number(order.userId)) {
      throw new ForbiddenException('Access denied: You can only cancel your own orders');
    }

    const status = (order.orderStatus ?? '').toUpperCase();
    if (status === 'CANCELLED') {
      throw new BadRequestException('This order has already been cancelled');
    }
    if (status !== 'PENDING' && status !== 'PROCESSING') {
      throw new BadRequestException('This order has already shipped and can no longer be cancelled');
    }

    const cleanReason = reason && reason.trim().length > 0 ? reason.trim().slice(0, 300) : 'Cancelled by customer';

    return this.prisma.$transaction(async (tx) => {
      await this.inventory.restoreOrderStock(tx, order.id, caller.id);
      return tx.order.update({
        where: { id: orderId },
        data: {
          orderStatus: 'CANCELLED',
          cancelledAt: new Date(),
          cancellationReason: cleanReason,
          ...(order.paymentStatus.toUpperCase() === 'PAID'
            ? { paymentStatus: 'REFUND_PENDING' }
            : {}),
        },
        include: ORDER_INCLUDE,
      });
    });
  }
}
