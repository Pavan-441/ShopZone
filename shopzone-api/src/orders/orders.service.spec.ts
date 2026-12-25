import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { Role } from '../common/enums/role.enum';
import { InventoryService } from '../inventory/inventory.service';
import { PaymentsService } from '../payments/payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { PromosService } from '../promos/promos.service';
import { SettingsService } from '../settings/settings.service';
import { GstCalculatorService } from '../tax/gst-calculator.service';
import type { CreateOrderDto } from './dto/order.dto';
import { OrdersService } from './orders.service';

describe('OrdersService', () => {
  const customer = { id: 1, email: 'c@test.com', name: 'Customer', role: Role.CUSTOMER };
  const other = { id: 2, email: 'o@test.com', name: 'Other', role: Role.CUSTOMER };

  function makeService(orderOverride: Record<string, unknown> = {}) {
    const order = {
      id: 50,
      userId: 1,
      orderStatus: 'PENDING',
      paymentMethod: 'COD',
      paymentStatus: 'PENDING',
      cancellationReason: null,
      ...orderOverride,
    };
    const prisma = {
      order: {
        findUnique: jest.fn().mockResolvedValue(order),
        findUniqueOrThrow: jest.fn().mockImplementation(() => Promise.resolve(order)),
        update: jest.fn().mockImplementation(({ data }) => {
          Object.assign(order, data);
          return Promise.resolve(order);
        }),
        updateMany: jest.fn().mockImplementation(({ data }) => {
          Object.assign(order, data);
          return Promise.resolve({ count: 1 });
        }),
      },
      $transaction: jest.fn().mockImplementation((cb: (t: unknown) => unknown) => cb(prisma)),
      // Document counter (see common/document-numbers): the series exists and hands out number 1.
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ last_number: 1 }]),
    } as unknown as PrismaService;
    const payments = { verifyPayment: jest.fn().mockReturnValue(true) } as unknown as PaymentsService;
    const inventory = {
      allocateFefo: jest.fn().mockResolvedValue(new Map()),
      restoreOrderStock: jest.fn().mockResolvedValue(undefined),
    } as unknown as InventoryService;
    const gst = new GstCalculatorService();
    const promos = { validateCoupon: jest.fn() } as unknown as PromosService;
    const settings = { get: jest.fn().mockResolvedValue({ id: 1n, stateCode: '36', invoicePrefix: 'ORD' }) } as unknown as SettingsService;
    const audit = { log: jest.fn().mockResolvedValue({}) } as unknown as AuditService;
    return { service: new OrdersService(prisma, payments, inventory, gst, promos, settings, {} as PlatformPrismaService, audit), prisma, inventory, audit };
  }

  it('cancels a pending COD order with trimmed reason', async () => {
    const { service } = makeService();
    const res = await service.cancelOrder(50, customer, '  Ordered by mistake  ');
    expect(res.orderStatus).toBe('CANCELLED');
    expect(res.cancellationReason).toBe('Ordered by mistake');
    expect(res.paymentStatus).toBe('PENDING');
  });

  it('moves paid order to REFUND_PENDING when cancelled', async () => {
    const { service } = makeService({ orderStatus: 'PROCESSING', paymentMethod: 'RAZORPAY', paymentStatus: 'PAID' });
    const res = await service.cancelOrder(50, customer);
    expect(res.paymentStatus).toBe('REFUND_PENDING');
    expect(res.cancellationReason).toBe('Cancelled by customer');
  });

  it('rejects cancelling a shipped order', async () => {
    const { service } = makeService({ orderStatus: 'SHIPPED' });
    await expect(service.cancelOrder(50, customer, 'x')).rejects.toThrow(BadRequestException);
  });

  it('forbids another customer from cancelling', async () => {
    const { service } = makeService();
    await expect(service.cancelOrder(50, other)).rejects.toThrow(ForbiddenException);
  });

  it('locks delivered and cancelled orders against admin status changes', async () => {
    const { service } = makeService({ orderStatus: 'DELIVERED' });
    await expect(service.updateStatus(50, 'PROCESSING')).rejects.toThrow(BadRequestException);
  });

  it('charges a B2B buyer the wholesale price on a COD order and leaves their khata alone', async () => {
    const b2bBuyer = { id: 10, email: 'b2b@test.com', name: 'B2B Buyer', role: Role.B2B_BUYER };
    const prisma: any = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 10n,
          role: 'B2B_BUYER',
          storeId: 1n,
          currentBalance: 1000,
        }),
        updateMany: jest.fn(),
      },
      cart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 3n,
          cartItems: [
            {
              id: 9n,
              productId: 101n,
              quantity: 10,
              products: {
                id: 101n,
                name: 'Sugar 1kg',
                price: 50,
                wholesalePrice: 40,
                minB2bQty: 5,
                gstRate: 0,
                taxInclusive: true,
                active: true,
                enabled: true,
                showOnline: true,
              },
            },
          ],
        }),
      },
      order: {
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 77n, ...data })),
        findUniqueOrThrow: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve({ id: where.id, channel: 'B2B', paymentMethod: 'COD', paymentStatus: 'PENDING', totalAmount: 400 }),
        ),
      },
      orderItem: {
        create: jest.fn().mockResolvedValue({ id: 1n }),
      },
      cartItem: {
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      partyLedger: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn().mockImplementation((cb: (t: unknown) => unknown) => cb(prisma)),
      // Document counter (see common/document-numbers): the series exists and hands out number 1.
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ last_number: 1 }]),
    };
    const payments = { verifyPayment: jest.fn() } as unknown as PaymentsService;
    const inventory = { allocateFefo: jest.fn().mockResolvedValue(new Map()) } as unknown as InventoryService;
    const gst = new GstCalculatorService();
    const promos = {
      validateCoupon: jest.fn(),
      lineOffers: jest.fn((lines: unknown[]) => Promise.resolve(lines.map(() => ({ discount: 0, label: null })))),
    } as unknown as PromosService;
    const settings = { get: jest.fn().mockResolvedValue({ id: 1n, stateCode: '36', invoicePrefix: 'ORD' }) } as unknown as SettingsService;
    const audit = { log: jest.fn() } as unknown as AuditService;

    const svc = new OrdersService(prisma, payments, inventory, gst, promos, settings, {} as PlatformPrismaService, audit);
    const request: CreateOrderDto = {
      userId: 10,
      shippingAddress: '123 Market Rd',
      contactPhone: '9876543210',
      paymentMethod: 'COD',
    };
    const res = await svc.createOrder(request, b2bBuyer);

    expect(res.channel).toBe('B2B');
    expect(prisma.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channel: 'B2B',
          totalAmount: 400,
          paymentMethod: 'COD',
          paymentStatus: 'PENDING',
        }),
      }),
    );
    // The cart lines are claimed with the quantity that was priced, so a second submit finds nothing to order.
    expect(prisma.cartItem.deleteMany).toHaveBeenCalledWith({ where: { OR: [{ id: 9n, quantity: 10 }] } });
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
    expect(prisma.partyLedger.create).not.toHaveBeenCalled();

    // Khata is for the shop counter only.
    prisma.order.create.mockClear();
    await expect(svc.createOrder({ ...request, paymentMethod: 'KHATA' }, b2bBuyer)).rejects.toThrow(BadRequestException);
    expect(prisma.order.create).not.toHaveBeenCalled();
  });

  describe('a cart holding a product that is no longer sold online', () => {
    const request: CreateOrderDto = {
      userId: 1,
      shippingAddress: '123 Market Rd',
      contactPhone: '9876543210',
      paymentMethod: 'COD',
    };

    function makeCart(product: { active: boolean; enabled: boolean; showOnline: boolean }) {
      const prisma: any = {
        user: { findUnique: jest.fn().mockResolvedValue({ id: 1n, role: 'CUSTOMER', storeId: 1n }) },
        cart: {
          findFirst: jest.fn().mockResolvedValue({
            id: 3n,
            cartItems: [
              {
                id: 9n,
                productId: 101n,
                quantity: 2,
                products: { id: 101n, name: 'Sugar 1kg', price: 50, minB2bQty: 1, gstRate: 0, taxInclusive: true, ...product },
              },
            ],
          }),
        },
        order: {
          findFirst: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 77n, ...data })),
          findUniqueOrThrow: jest.fn().mockResolvedValue({ id: 77n }),
        },
        orderItem: { create: jest.fn().mockResolvedValue({ id: 1n }) },
        cartItem: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
        $transaction: jest.fn().mockImplementation((cb: (t: unknown) => unknown) => cb(prisma)),
        $executeRaw: jest.fn().mockResolvedValue(1),
        $queryRaw: jest.fn().mockResolvedValue([{ last_number: 1 }]),
      };
      const payments = {
        verifyPayment: jest.fn().mockReturnValue(true),
        assertPaymentCoversOrder: jest.fn().mockResolvedValue(undefined),
      } as unknown as PaymentsService;
      const inventory = { allocateFefo: jest.fn().mockResolvedValue(new Map()) } as unknown as InventoryService;
      const promos = {
        lineOffers: jest.fn((lines: unknown[]) => Promise.resolve(lines.map(() => ({ discount: 0, label: null })))),
      } as unknown as PromosService;
      const settings = {
        get: jest.fn().mockResolvedValue({ id: 1n, stateCode: '36', invoicePrefix: 'ORD', upiId: 'shop@upi' }),
      } as unknown as SettingsService;
      const service = new OrdersService(
        prisma, payments, inventory, new GstCalculatorService(), promos, settings, {} as PlatformPrismaService,
      );
      return { service, prisma };
    }

    it.each([
      ['hidden from the storefront', { active: true, enabled: true, showOnline: false }],
      ['switched off', { active: true, enabled: false, showOnline: true }],
      ['deleted', { active: false, enabled: true, showOnline: true }],
    ])('is refused a quote and a COD order when the product is %s', async (_state, product) => {
      const { service, prisma } = makeCart(product);
      await expect(service.quote({}, customer)).rejects.toThrow('Sugar 1kg is no longer available online');
      await expect(service.createOrder(request, customer)).rejects.toThrow(ConflictException);
      expect(prisma.order.create).not.toHaveBeenCalled();
    });

    it.each([
      ['RAZORPAY', { razorpayPaymentId: 'pay_1', razorpayOrderId: 'order_1', razorpaySignature: 'sig' }],
      ['UPI', { upiReference: '123456789012' }],
    ])('still becomes an order when the customer has already paid by %s', async (paymentMethod, paid) => {
      const { service, prisma } = makeCart({ active: true, enabled: false, showOnline: true });
      await service.createOrder({ ...request, ...paid, paymentMethod }, customer);
      expect(prisma.order.create).toHaveBeenCalledTimes(1);
    });
  });
});
