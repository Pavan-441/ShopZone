import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { PaymentsService } from './payments.service';

describe('PaymentsService', () => {
  let service: PaymentsService;

  beforeEach(() => {
    const config = {
      get: (_key: string, def?: string) => {
        if (_key === 'RAZORPAY_KEY_ID') return 'rzp_test_shopzone';
        if (_key === 'RAZORPAY_KEY_SECRET') return 'shopzone_secret_key_12345';
        if (_key === 'PAYMENT_CURRENCY') return 'INR';
        return def;
      },
    } as unknown as ConfigService;
    service = new PaymentsService(config);
  });

  it('creates a payment order with paise subunits', () => {
    const res = service.createPaymentOrder(1, 27.5, 'INR');
    expect(res.amount).toBe(2750);
    expect(res.amountInSubunits).toBe(2750);
    expect(res.gateway).toBe('RAZORPAY');
    expect(res.razorpayOrderId).toMatch(/^order_test_sim_/);
  });

  it('verifies sandbox test tokens deterministically', () => {
    expect(service.verifyPayment({ razorpayPaymentId: 'pay_test_success_123' })).toBe(true);
    expect(service.verifyPayment({ razorpayPaymentId: 'pay_test_fail_123' })).toBe(false);
    expect(service.verifyPayment({ razorpaySignature: 'simulated_valid_signature_abc' })).toBe(true);
  });

  it('verifies real HMAC-SHA256 Razorpay signatures', () => {
    const orderId = 'order_123';
    const paymentId = 'pay_456';
    const sig = crypto
      .createHmac('sha256', 'shopzone_secret_key_12345')
      .update(`${orderId}|${paymentId}`)
      .digest('hex');

    expect(service.verifyPayment({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: sig })).toBe(true);
    expect(service.verifyPayment({ razorpayOrderId: orderId, razorpayPaymentId: paymentId, razorpaySignature: 'bad' })).toBe(false);
  });
});
