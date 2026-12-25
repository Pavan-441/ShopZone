import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PlatformPrismaService } from '../prisma/platform-prisma.service';
import { PaymentsService } from './payments.service';

describe('PaymentsService', () => {
  let service: PaymentsService;

  beforeEach(() => {
    const config = {
      get: (_key: string, def?: string) => {
        if (_key === 'PAYMENT_MODE') return 'sandbox';
        if (_key === 'RAZORPAY_KEY_ID') return 'rzp_test_shopzone';
        if (_key === 'RAZORPAY_KEY_SECRET') return 'shopzone_secret_key_12345';
        if (_key === 'PAYMENT_CURRENCY') return 'INR';
        return def;
      },
    } as unknown as ConfigService;
    const prisma = {
      order: { findFirst: jest.fn().mockResolvedValue(null) },
    } as unknown as PlatformPrismaService;
    service = new PaymentsService(config, prisma);
  });

  it('creates a payment order with paise subunits', async () => {
    const res = await service.createPaymentOrder(1, 27.5, 'INR');
    expect(res.amount).toBe(2750);
    expect(res.amountInSubunits).toBe(2750);
    expect(res.gateway).toBe('RAZORPAY');
    expect(res.razorpayOrderId).toMatch(/^order_test_sim_/);
  });

  it('verifies sandbox test tokens deterministically', () => {
    expect(
      service.verifyPayment({ razorpayPaymentId: 'pay_test_success_123' }),
    ).toBe(true);
    expect(
      service.verifyPayment({ razorpayPaymentId: 'pay_test_fail_123' }),
    ).toBe(false);
    expect(
      service.verifyPayment({
        razorpaySignature: 'simulated_valid_signature_abc',
      }),
    ).toBe(true);
  });

  it('verifies real HMAC-SHA256 Razorpay signatures', () => {
    const orderId = 'order_123';
    const paymentId = 'pay_456';
    const sig = crypto
      .createHmac('sha256', 'shopzone_secret_key_12345')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(
      service.verifyPayment({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: sig,
      }),
    ).toBe(true);
    expect(
      service.verifyPayment({
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: 'bad',
      }),
    ).toBe(false);
  });

  describe('webhook', () => {
    const webhookSecret = 'whsec_test';
    const order = {
      id: 9n,
      orderStatus: 'PENDING',
      paymentStatus: 'PENDING',
      paymentId: null,
      totalAmount: 499.5,
    };

    const makeWebhookService = () => {
      const config = {
        get: (key: string, def?: string) =>
          ({
            PAYMENT_MODE: 'sandbox',
            RAZORPAY_KEY_SECRET: 'k',
            PAYMENT_CURRENCY: 'INR',
            RAZORPAY_WEBHOOK_SECRET: webhookSecret,
          })[key] ?? def,
      } as unknown as ConfigService;
      const prisma = {
        order: {
          findFirst: jest.fn().mockResolvedValue(order),
          update: jest.fn().mockResolvedValue({}),
        },
      };
      return {
        svc: new PaymentsService(
          config,
          prisma as unknown as PlatformPrismaService,
        ),
        prisma,
      };
    };

    const captured = (amount: number, currency = 'INR') => {
      const body = {
        event: 'payment.captured',
        payload: {
          payment: {
            entity: { id: 'pay_1', order_id: 'order_1', amount, currency },
          },
        },
      };
      const raw = Buffer.from(JSON.stringify(body));
      const sig = crypto
        .createHmac('sha256', webhookSecret)
        .update(raw)
        .digest('hex');
      return [body, sig, raw] as const;
    };

    it('marks the order paid when the captured amount matches the total', async () => {
      const { svc, prisma } = makeWebhookService();
      const res = await svc.handleRazorpayWebhook(...captured(49950));
      expect(res.updated).toBe(true);
      expect(prisma.order.update).toHaveBeenCalledTimes(1);
    });

    it('leaves the order unpaid when the amount or currency differs', async () => {
      const { svc, prisma } = makeWebhookService();
      expect((await svc.handleRazorpayWebhook(...captured(100))).updated).toBe(
        false,
      );
      expect(
        (await svc.handleRazorpayWebhook(...captured(49950, 'USD'))).updated,
      ).toBe(false);
      expect(prisma.order.update).not.toHaveBeenCalled();
    });
  });
});
