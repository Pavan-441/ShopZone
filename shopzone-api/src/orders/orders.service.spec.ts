import { BadRequestException, ForbiddenException } from '@nestjs/common';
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
    return { service: new OrdersService(prisma, payments, inventory, gst, promos, settings), prisma, inventory };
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
});
