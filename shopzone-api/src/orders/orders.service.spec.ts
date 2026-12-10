import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { Role } from '../common/enums/role.enum';
import { InventoryService } from '../inventory/inventory.service';
import { PaymentsService } from '../payments/payments.service';
import { PrismaService } from '../prisma/prisma.service';
import { PromosService } from '../promos/promos.service';
import { SettingsService } from '../settings/settings.service';
import { GstCalculatorService } from '../tax/gst-calculator.service';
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
        update: jest.fn().mockImplementation(({ data }) => Promise.resolve({ ...order, ...data })),
      },
      $transaction: jest.fn().mockImplementation((cb: (t: unknown) => unknown) => cb(prisma)),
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
    return { service: new OrdersService(prisma, payments, inventory, gst, promos, settings, audit), prisma, inventory, audit };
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

  it('applies B2B wholesale price, channel B2B, and KHATA debit on createOrder', async () => {
    const b2bBuyer = { id: 10, email: 'b2b@test.com', name: 'B2B Buyer', role: Role.B2B_BUYER };
    const prisma: any = {
      user: {
        findUnique: jest.fn().mockResolvedValue({
          id: 10n,
          role: 'B2B_BUYER',
          creditLimit: 5000,
          currentBalance: 1000,
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      cart: {
        findFirst: jest.fn().mockResolvedValue({
          id: 3n,
          cartItems: [
            {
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
              },
            },
          ],
        }),
      },
      storeSettings: {
        update: jest.fn().mockResolvedValue({ id: 1n, nextInvoiceSeq: 2 }),
      },
      order: {
        create: jest.fn().mockImplementation(({ data }) => Promise.resolve({ id: 77n, ...data })),
        findUniqueOrThrow: jest.fn().mockImplementation(({ where }) =>
          Promise.resolve({ id: where.id, channel: 'B2B', paymentMethod: 'KHATA', paymentStatus: 'PAID', totalAmount: 400 }),
        ),
      },
      orderItem: {
        create: jest.fn().mockResolvedValue({ id: 1n }),
      },
      cartItem: {
        deleteMany: jest.fn().mockResolvedValue({}),
      },
      partyLedger: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn().mockImplementation((cb: (t: unknown) => unknown) => cb(prisma)),
    };
    const payments = { verifyPayment: jest.fn() } as unknown as PaymentsService;
    const inventory = { allocateFefo: jest.fn().mockResolvedValue(new Map()) } as unknown as InventoryService;
    const gst = new GstCalculatorService();
    const promos = { validateCoupon: jest.fn() } as unknown as PromosService;
    const settings = { get: jest.fn().mockResolvedValue({ id: 1n, stateCode: '36', invoicePrefix: 'ORD' }) } as unknown as SettingsService;
    const audit = { log: jest.fn() } as unknown as AuditService;

    const svc = new OrdersService(prisma, payments, inventory, gst, promos, settings, audit);
    const res = await svc.createOrder(
      {
        userId: 10,
        shippingAddress: '123 Market Rd',
        contactPhone: '9876543210',
        paymentMethod: 'KHATA',
      } as any,
      b2bBuyer,
    );

    expect(res.channel).toBe('B2B');
    expect(res.paymentMethod).toBe('KHATA');
    expect(res.paymentStatus).toBe('PAID');
    expect(prisma.order.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          channel: 'B2B',
          totalAmount: 400,
          paymentMethod: 'KHATA',
          paymentStatus: 'PAID',
        }),
      }),
    );
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 10n },
      data: { currentBalance: 1400 },
    });
    expect(prisma.partyLedger.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        partyType: 'CUSTOMER',
        partyId: 10n,
        entryType: 'DEBIT',
        amount: 400,
        balanceAfter: 1400,
        referenceType: 'ORDER',
      }),
    });
  });
});
