import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma, Product, User } from '@prisma/client';
import * as crypto from 'crypto';
import { AuditService } from '../audit/audit.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { Role } from '../common/enums/role.enum';
import { InventoryService } from '../inventory/inventory.service';
import { PaymentsService } from '../payments/payments.service';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { PrismaService, StoreTransaction } from '../prisma/prisma.service';
import { runInStore } from '../common/store-context';
import { PromosService } from '../promos/promos.service';
import { SettingsService } from '../settings/settings.service';
import { GstCalculatorService, InvoiceTaxSummary } from '../tax/gst-calculator.service';
import { CreateOrderDto } from './dto/order.dto';
import {
  UPI_METHOD,
  UPI_REFERENCE_RULE,
  UpiReviewOutcome,
  cancellationReasonFor,
  decideUpiReview,
  normalizeUpiReference,
  paymentStatusAfterCancel,
  upiShippingBlock,
} from './upi-payment';

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const UPI_REFERENCE_REUSED = 'This UPI reference has already been used for another order';

const ORDER_INCLUDE = {
  user: { select: { id: true, name: true, email: true } },
  orderItems: { include: { product: true }, orderBy: { id: 'asc' as const } },
};

export type OrderWithItems = Prisma.OrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

/** The customer's price for their cart: the figures an order placed right now would carry. */
export interface OrderQuote {
  readonly subtotalAmount: number;
  readonly discountAmount: number;
  readonly cgstAmount: number;
  readonly sgstAmount: number;
  readonly igstAmount: number;
  readonly roundOff: number;
  /** What the customer pays, in whole rupees. This, never a browser-side sum, is the payable amount. */
  readonly totalAmount: number;
  readonly couponCode: string | null;
  readonly channel: 'B2B' | 'B2C';
}

export interface QuoteInput {
  readonly userId?: number;
  readonly couponCode?: string;
  readonly placeOfSupplyStateCode?: string;
}

type CartLine = Omit<Prisma.CartItemGetPayload<{ include: { products: true } }>, 'productId' | 'products'> & {
  productId: bigint;
  products: Product;
};

interface PricedCart {
  readonly user: User;
  readonly cartId: bigint;
  readonly lines: readonly CartLine[];
  readonly unitPrices: readonly number[];
  readonly channel: 'B2B' | 'B2C';
  readonly couponCode: string | null;
  readonly storeSettings: Awaited<ReturnType<SettingsService['get']>>;
  readonly posState: string;
  readonly taxSummary: InvoiceTaxSummary;
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
    private readonly inventory: InventoryService,
    private readonly gstCalculator: GstCalculatorService,
    private readonly promos: PromosService,
    private readonly settings: SettingsService,
    // Only for the public invoice check, which has no signed-in user and so no store until the order is found.
    private readonly platform: PlatformPrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /**
   * Prices a user's cart the way an order would be priced right now (wholesale price breaks, coupon, GST,
   * whole-rupee rounding). This is the only source of the payable amount: the checkout shows it and online
   * payment sessions are opened for exactly this figure, so what a customer pays always equals the order total.
   */
  async quote(input: QuoteInput, caller: AuthUser): Promise<OrderQuote> {
    const userId = input.userId ?? caller.id;
    this.assertCanActFor(userId, caller);
    const priced = await this.priceCart({
      userId,
      couponCode: input.couponCode,
      placeOfSupplyStateCode: input.placeOfSupplyStateCode,
    });
    this.assertSameStore(priced.user, caller);
    const { taxSummary } = priced;
    return {
      subtotalAmount: taxSummary.subtotalAmount,
      discountAmount: taxSummary.discountAmount,
      cgstAmount: taxSummary.cgstAmount,
      sgstAmount: taxSummary.sgstAmount,
      igstAmount: taxSummary.igstAmount,
      roundOff: taxSummary.roundOff,
      totalAmount: taxSummary.totalAmount,
      couponCode: priced.couponCode,
      channel: priced.channel,
    };
  }

  async createOrder(dto: CreateOrderDto, caller: AuthUser): Promise<OrderWithItems> {
    this.assertCanActFor(dto.userId, caller);

    const digitsOnly = dto.contactPhone.replace(/[^0-9]/g, '');
    if (digitsOnly.length < 10) {
      throw new BadRequestException('Valid contact phone number is required (at least 10 digits)');
    }

    // 'RAZORPAY' (or its alias 'PAYMENT_GATEWAY') means the customer paid online and the request carries
    // the Razorpay ids and signature; they are verified below before the order is accepted.
    // 'UPI' means the customer paid the shop's own UPI id and sends the reference; staff confirm it later.
    const rawMethod = dto.paymentMethod.trim().toUpperCase();
    const isGateway = rawMethod === 'RAZORPAY' || rawMethod === 'PAYMENT_GATEWAY';
    const isKhata = rawMethod === 'KHATA';
    const isUpi = rawMethod === UPI_METHOD;
    if (!isGateway && !isKhata && !isUpi && rawMethod !== 'COD') {
      throw new BadRequestException(`Unsupported payment method: ${dto.paymentMethod}`);
    }
    const upiReference = isUpi ? normalizeUpiReference(dto.upiReference) : undefined;
    if (isUpi && !upiReference) {
      throw new BadRequestException(
        `Enter the UPI reference (${UPI_REFERENCE_RULE}) shown in your UPI app after paying`,
      );
    }

    const {
      user,
      cartId,
      lines: validItems,
      unitPrices: itemUnitPrices,
      channel: orderChannel,
      couponCode: appliedCouponCode,
      storeSettings,
      posState,
      taxSummary,
    } = await this.priceCart({
      userId: dto.userId,
      couponCode: dto.couponCode,
      placeOfSupplyStateCode: dto.placeOfSupplyStateCode,
    });
    this.assertSameStore(user, caller);

    let paymentStatus = 'PENDING';
    let orderStatus = 'PENDING';
    let paymentId: string;
    let razorpayOrderId: string | null = null;
    let resolvedPaymentMethod = 'COD';

    if (isGateway) {
      const pId = dto.razorpayPaymentId ?? dto.paymentDetails?.razorpayPaymentId ?? dto.paymentId;
      const rzOrderId = dto.razorpayOrderId ?? dto.paymentDetails?.razorpayOrderId;
      const sig = dto.razorpaySignature ?? dto.paymentDetails?.razorpaySignature;

      // Step 2 of the payment flow: the Razorpay signature must be genuine (see PaymentsService).
      const verified = this.payments.verifyPayment({
        razorpayOrderId: rzOrderId,
        razorpayPaymentId: pId,
        razorpaySignature: sig,
      });
      if (!verified || !pId) {
        throw new BadRequestException('Payment verification failed');
      }

      paymentStatus = 'PAID';
      orderStatus = 'PROCESSING';
      paymentId = pId;
      razorpayOrderId = rzOrderId ?? null;
      resolvedPaymentMethod = 'RAZORPAY';
    } else if (isKhata) {
      paymentStatus = 'PAID';
      orderStatus = 'PROCESSING';
      paymentId = `KHATA-${crypto.randomUUID().toUpperCase()}`;
      resolvedPaymentMethod = 'KHATA';
    } else if (isUpi && upiReference) {
      // The payment stays PENDING (and the order PENDING) until staff confirm the money arrived; the
      // reference is stored as the payment id so it can be matched against the bank statement.
      paymentId = upiReference;
      resolvedPaymentMethod = UPI_METHOD;
    } else {
      // Always generated, and a full UUID: payment ids are unique across all orders, so a client-supplied id
      // could block someone else's real payment, and a short random id would eventually repeat.
      paymentId = `COD-${crypto.randomUUID().toUpperCase()}`;
    }

    if (isUpi) {
      if (!storeSettings.upiId?.trim()) {
        throw new BadRequestException('UPI payment is not available for this store. Please choose another payment method.');
      }
      const reused = await this.prisma.order.findFirst({ where: { paymentId }, select: { id: true } });
      if (reused) throw new ConflictException(UPI_REFERENCE_REUSED);
    }

    if (isKhata) {
      const availableCredit = r2((user.creditLimit ?? 0) - (user.currentBalance ?? 0));
      if (availableCredit < taxSummary.totalAmount) {
        throw new BadRequestException(
          `Insufficient Khata credit (available: ₹${availableCredit.toFixed(2)}, required: ₹${taxSummary.totalAmount.toFixed(2)})`,
        );
      }
    }

    // Step 3 of the payment flow: the money actually collected must equal the total computed above, and
    // must not already have paid for another order. A no-op for COD/Khata and in sandbox mode.
    if (isGateway) {
      await this.payments.assertPaymentCoversOrder({
        razorpayOrderId,
        razorpayPaymentId: paymentId,
        expectedTotal: taxSummary.totalAmount,
      });
    }

    return this.prisma.$transaction(async (tx) => {
      const seqRow = await tx.storeSettings.update({
        where: { id: storeSettings.id },
        data: { nextInvoiceSeq: { increment: 1 } },
      });
      const seqNum = seqRow.nextInvoiceSeq - 1;
      // Every store counts its own orders from 1; the order number is unique within a store.
      const orderNumber = `${storeSettings.invoicePrefix || 'ORD'}-${new Date().getFullYear()}-${String(seqNum).padStart(5, '0')}`;
      const verificationHash = crypto.createHash('sha256').update(`${orderNumber}|${user.id}|${Date.now()}`).digest('hex').slice(0, 24);

      const order = await tx.order.create({
        data: {
          storeId: user.storeId,
          orderNumber,
          channel: orderChannel,
          userId: user.id,
          subtotalAmount: taxSummary.subtotalAmount,
          discountAmount: taxSummary.discountAmount,
          couponCode: appliedCouponCode,
          cgstAmount: taxSummary.cgstAmount,
          sgstAmount: taxSummary.sgstAmount,
          igstAmount: taxSummary.igstAmount,
          roundOff: taxSummary.roundOff,
          totalAmount: taxSummary.totalAmount,
          buyerGstin: dto.buyerGstin?.trim().toUpperCase() || null,
          placeOfSupplyStateCode: posState,
          verificationHash,
          orderStatus,
          shippingAddress: dto.shippingAddress.trim(),
          contactPhone: dto.contactPhone.trim(),
          paymentMethod: resolvedPaymentMethod,
          paymentStatus,
          paymentId,
          razorpayOrderId,
        },
      });

      if (isKhata) {
        const freshUser = await tx.user.findUnique({ where: { id: user.id } });
        const currentBal = freshUser?.currentBalance ?? user.currentBalance ?? 0;
        const creditLim = freshUser?.creditLimit ?? user.creditLimit ?? 0;
        if (r2(creditLim - currentBal) < taxSummary.totalAmount) {
          throw new BadRequestException('Insufficient Khata credit');
        }
        const nextBalance = r2(currentBal + taxSummary.totalAmount);
        await tx.user.update({
          where: { id: user.id },
          data: { currentBalance: nextBalance },
        });
        await tx.partyLedger.create({
          data: {
            storeId: user.storeId,
            partyType: 'CUSTOMER',
            partyId: user.id,
            entryType: 'DEBIT',
            amount: taxSummary.totalAmount,
            balanceAfter: nextBalance,
            paymentMode: 'KHATA',
            referenceType: 'ORDER',
            referenceId: order.id,
            notes: `Order ${orderNumber} paid via Khata`,
            createdBy: BigInt(caller.id),
          },
        });
      }

      if (appliedCouponCode) {
        await tx.coupon.updateMany({
          where: { code: appliedCouponCode },
          data: { usedCount: { increment: 1 } },
        });
      }

      const allocMap = await this.inventory.allocateFefo(
        tx,
        validItems.map((item) => ({
          productId: Number(item.productId),
          productName: item.products.name ?? 'Product',
          quantity: item.quantity,
        })),
        order.id,
        caller.id,
      );

      for (let idx = 0; idx < validItems.length; idx++) {
        const item = validItems[idx];
        const taxLine = taxSummary.lines[idx];
        const unitPrice = itemUnitPrices[idx];
        const pid = Number(item.productId);
        const alloc = allocMap.get(pid);
        const createdItem = await tx.orderItem.create({
          data: {
            orderId: order.id,
            productId: item.productId,
            productName: item.products.name ?? 'Unknown Product',
            productPrice: unitPrice,
            productImageUrl: item.products.imageUrl ?? null,
            hsnCode: item.products.hsnCode ?? null,
            gstRate: item.products.gstRate ?? 0,
            taxableAmount: taxLine.taxableAmount,
            taxAmount: taxLine.taxAmount,
            discountAmount: taxLine.discountAmount,
            quantity: item.quantity,
            subtotal: taxLine.lineTotal,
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

      await tx.cartItem.deleteMany({ where: { cartId: cartId } });
      return tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: ORDER_INCLUDE,
      });
    }).catch((error: unknown) => {
      throw this.translateOrderWriteError(error, isUpi);
    });
  }

  /**
   * Loads the user and their cart and prices it: wholesale price breaks, coupon, GST and rounding.
   * Used by both `quote` and `createOrder` so the two can never disagree. Has no side effects.
   */
  private async priceCart(input: {
    readonly userId: number;
    readonly couponCode?: string;
    readonly placeOfSupplyStateCode?: string;
  }): Promise<PricedCart> {
    const user = await this.prisma.user.findUnique({ where: { id: input.userId } });
    if (!user) throw new NotFoundException(`User not found with id: ${input.userId}`);

    const cart = await this.prisma.cart.findFirst({
      where: { userId: input.userId },
      include: { cartItems: { include: { products: true } } },
    });
    const lines: readonly CartLine[] = (cart?.cartItems ?? []).flatMap((item) =>
      item.productId !== null && item.products !== null
        ? [{ ...item, productId: item.productId, products: item.products }]
        : [],
    );
    if (!cart || lines.length === 0) {
      throw new BadRequestException('Cannot place order: Cart is empty');
    }

    const isB2bBuyer = user.role === Role.B2B_BUYER;
    const pricing = lines.map((item) => {
      const prod = item.products;
      const minQty = prod.minB2bQty ?? 1;
      const wholesalePrice = prod.wholesalePrice;
      const wholesale =
        wholesalePrice != null && ((isB2bBuyer && item.quantity >= minQty) || (minQty > 1 && item.quantity >= minQty));
      return { wholesale, unitPrice: wholesale && wholesalePrice != null ? wholesalePrice : (prod.price ?? 0) };
    });
    const unitPrices = pricing.map((p) => p.unitPrice);
    const channel = pricing.some((p) => p.wholesale) ? 'B2B' : 'B2C';

    const rawTotalBeforeDiscount = lines.reduce((sum, item, idx) => sum + unitPrices[idx] * item.quantity, 0);

    let couponDiscount = 0;
    let couponCode: string | null = null;
    if (input.couponCode && input.couponCode.trim().length > 0) {
      const validated = await this.promos.validateCoupon({
        code: input.couponCode,
        orderAmount: rawTotalBeforeDiscount,
        channel,
      });
      couponDiscount = validated.discountAmount;
      couponCode = validated.coupon.code;
    }

    // The customer's own store decides the UPI id, the GST origin state and the invoice numbering.
    const storeSettings = await this.settings.get(Number(user.storeId ?? 1));
    const posState = input.placeOfSupplyStateCode?.trim() || storeSettings.stateCode || '36';
    const taxSummary = this.gstCalculator.calculateInvoice(
      lines.map((item, idx) => ({
        productId: Number(item.productId),
        unitPrice: unitPrices[idx],
        quantity: item.quantity,
        gstRate: item.products.gstRate ?? 0,
        taxInclusive: item.products.taxInclusive ?? true,
      })),
      storeSettings.stateCode || '36',
      posState,
      couponDiscount,
    );

    return { user, cartId: cart.id, lines, unitPrices, channel, couponCode, storeSettings, posState, taxSummary };
  }

  private assertCanActFor(userId: number, caller: AuthUser): void {
    const isAdmin = caller.role === Role.ADMIN || caller.role === Role.MANAGER;
    if (!isAdmin && caller.id !== userId) {
      throw new ForbiddenException('Access denied: Cannot place order for another user');
    }
  }

  /** Staff can act for customers, but only customers of their own store. */
  private assertSameStore(user: User, caller: AuthUser): void {
    if (caller.id !== Number(user.id) && Number(user.storeId ?? 1) !== (caller.storeId ?? 1)) {
      throw new ForbiddenException('Access denied: user belongs to another store');
    }
  }

  /**
   * Applies `data` only if the order is still in the state the caller based its decision on.
   * Decisions (cancel, review, status change) are made on a read taken before the transaction, so two staff,
   * or staff and the customer, acting together could both pass the checks. Whoever writes second now gets a
   * 409 instead of overwriting the first change or restoring stock twice.
   */
  private async updateIfUnchanged(
    tx: StoreTransaction,
    seen: { readonly id: bigint; readonly orderStatus: string; readonly paymentStatus: string },
    data: Prisma.OrderUpdateManyMutationInput,
  ): Promise<void> {
    const { count } = await tx.order.updateMany({
      where: { id: seen.id, orderStatus: seen.orderStatus, paymentStatus: seen.paymentStatus },
      data,
    });
    if (count !== 1) {
      throw new ConflictException('This order was just changed by someone else. Refresh and try again.');
    }
  }

  /**
   * Turns a unique-index violation on the payment columns into the same 409 the pre-checks give. Any other
   * failure, including a duplicate on another unique column, is passed through unchanged so it is not
   * mistaken for a payment replay.
   */
  private translateOrderWriteError(error: unknown, isUpi: boolean): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const meta = error.meta?.target;
      const target = Array.isArray(meta) ? meta.join(',') : typeof meta === 'string' ? meta : '';
      if (target.includes('payment_id') || target.includes('razorpay_order_id')) {
        return new ConflictException(isUpi ? UPI_REFERENCE_REUSED : 'This payment has already been used for an order');
      }
    }
    return error;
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
    if (isAdmin && Number(order.storeId ?? 1) !== (caller.storeId ?? 1)) {
      throw new ForbiddenException('Access denied: order belongs to another store');
    }
    return order;
  }

  findAll(storeId = 1) {
    return this.prisma.order.findMany({
      where: { storeId: BigInt(storeId) },
      include: ORDER_INCLUDE,
      orderBy: { orderDate: 'desc' },
    });
  }

  async updateStatus(orderId: number, newStatus: string, actor?: AuthUser): Promise<OrderWithItems> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException(`Order not found with id: ${orderId}`);
    if (actor && Number(order.storeId ?? 1) !== (actor.storeId ?? 1)) {
      throw new ForbiddenException('Access denied: order belongs to another store');
    }

    const currentStatus = (order.orderStatus ?? '').toUpperCase();
    if (currentStatus === 'DELIVERED' || currentStatus === 'CANCELLED') {
      throw new BadRequestException(
        `Order #${orderId} is already ${currentStatus.toLowerCase()} and can no longer be changed`,
      );
    }

    const targetStatus = newStatus.trim().toUpperCase();
    const blocked = upiShippingBlock(order, targetStatus);
    if (blocked) throw new BadRequestException(blocked);
    // A paid order that is cancelled becomes REFUND_PENDING, an unconfirmed UPI order REFUND_CHECK (see
    // paymentStatusAfterCancel). Refunds are not sent to Razorpay automatically yet: someone issues them by hand.
    const refundStatus = paymentStatusAfterCancel(order);
    const cancelPatch =
      targetStatus === 'CANCELLED'
        ? {
            cancelledAt: new Date(),
            cancellationReason: cancellationReasonFor(order.cancellationReason ?? 'Cancelled by the store', order),
            ...(refundStatus ? { paymentStatus: refundStatus } : {}),
          }
        : {};

    const codPaidPatch =
      targetStatus === 'DELIVERED' && order.paymentMethod.toUpperCase() === 'COD'
        ? { paymentStatus: 'PAID' }
        : {};

    return this.prisma.$transaction(async (tx) => {
      await this.updateIfUnchanged(tx, order, { orderStatus: targetStatus, ...cancelPatch, ...codPaidPatch });
      if (targetStatus === 'CANCELLED') {
        await this.inventory.restoreOrderStock(tx, order.id);
      }
      const updated = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });

      await this.audit?.log({
        actorId: actor?.id ?? null,
        actorRole: actor?.role ?? null,
        action: 'ORDER_STATUS_UPDATE',
        entityType: 'ORDER',
        entityId: orderId,
        before: { orderStatus: order.orderStatus, paymentStatus: order.paymentStatus },
        after: { orderStatus: updated.orderStatus, paymentStatus: updated.paymentStatus },
      });

      return updated;
    });
  }

  /**
   * Staff decision on a UPI order's payment, made after checking the bank or UPI app for the reference
   * stored as the order's payment id. Confirming marks it paid and starts processing; rejecting cancels the
   * order and releases its stock. See `decideUpiReview` for the exact rules.
   */
  async reviewUpiPayment(
    orderId: number,
    outcome: UpiReviewOutcome,
    note: string | undefined,
    actor: AuthUser,
  ): Promise<OrderWithItems> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException(`Order not found with id: ${orderId}`);
    if (Number(order.storeId ?? 1) !== (actor.storeId ?? 1)) {
      throw new ForbiddenException('Access denied: order belongs to another store');
    }

    const decision = decideUpiReview(order, outcome, note, new Date());
    if (!decision.ok) throw new BadRequestException(decision.reason);

    return this.prisma.$transaction(async (tx) => {
      // Stock goes back only after this call has won the race for the order (see updateIfUnchanged).
      await this.updateIfUnchanged(tx, order, decision.patch);
      if (decision.restoreStock) await this.inventory.restoreOrderStock(tx, order.id, actor.id);
      const updated = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
      await this.audit?.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: outcome === 'CONFIRMED' ? 'ORDER_UPI_PAYMENT_CONFIRMED' : 'ORDER_UPI_PAYMENT_REJECTED',
        entityType: 'ORDER',
        entityId: orderId,
        before: { orderStatus: order.orderStatus, paymentStatus: order.paymentStatus },
        after: { orderStatus: updated.orderStatus, paymentStatus: updated.paymentStatus },
      });
      return updated;
    });
  }

  async cancelOrder(orderId: number, caller: AuthUser, reason?: string): Promise<OrderWithItems> {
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

    // An unconfirmed UPI order may already have been paid, so the stored reason carries a refund-check note.
    const cleanReason = cancellationReasonFor(reason && reason.trim().length > 0 ? reason : 'Cancelled by customer', order);

    return this.prisma.$transaction(async (tx) => {
      // Paid orders become REFUND_PENDING and unconfirmed UPI orders REFUND_CHECK; the refund itself is
      // issued by hand (not automated yet).
      const refundStatus = paymentStatusAfterCancel(order);
      await this.updateIfUnchanged(tx, order, {
        orderStatus: 'CANCELLED',
        cancelledAt: new Date(),
        cancellationReason: cleanReason,
        ...(refundStatus ? { paymentStatus: refundStatus } : {}),
      });
      await this.inventory.restoreOrderStock(tx, order.id, caller.id);
      return tx.order.findUniqueOrThrow({ where: { id: orderId }, include: ORDER_INCLUDE });
    });
  }

  async verifyInvoiceByHash(hash: string) {
    // Public check: the verification hash is unique across all stores and the caller is not signed in, so the order
    // is found with the platform client and the seller's details are then read inside that order's own store.
    const order = await this.platform.order.findUnique({
      where: { verificationHash: hash },
      include: { orderItems: true },
    });
    if (!order) throw new NotFoundException('Invoice not found or invalid verification code');
    const orderStore = Number(order.storeId);
    const store = await runInStore(orderStore, () => this.settings.get(orderStore));
    return {
      verified: true,
      orderNumber: order.orderNumber ?? `ORD-${order.id}`,
      orderDate: order.orderDate,
      orderStatus: order.orderStatus,
      paymentStatus: order.paymentStatus,
      subtotalAmount: order.subtotalAmount,
      discountAmount: order.discountAmount,
      cgstAmount: order.cgstAmount,
      sgstAmount: order.sgstAmount,
      igstAmount: order.igstAmount,
      roundOff: order.roundOff,
      totalAmount: order.totalAmount,
      storeName: store.legalName,
      storeGstin: store.gstin,
      itemCount: order.orderItems.reduce((s, i) => s + i.quantity, 0),
    };
  }
}
