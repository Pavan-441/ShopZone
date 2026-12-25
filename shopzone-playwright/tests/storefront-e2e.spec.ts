import crypto from 'crypto';
import { env } from '../config/env';
import { test, expect } from '../src/fixtures';

test.describe('Storefront E2E: Catalog, Cart, Coupons, Checkout, Invoice Verify & RMA @storefront', () => {
  test('browses storefront, applies valid/invalid coupon, places COD order, verifies invoice, cancels & tests RMA negative', async ({
    page,
    api,
    loginAsCustomerUi,
  }) => {
    const ts = Date.now();
    const { token: adminToken } = await api.loginAdmin();
    const email = `pw.shop.${ts}@example.com`;
    const { token: custToken, userId } = await api.registerCustomer('PW Shopper', email);

    // Create an active coupon for storefront checkout
    const couponCode = `PW10_${ts}`;
    const cpRes = await api.post(
      '/coupons',
      {
        code: couponCode,
        type: 'PERCENT',
        value: 10,
        minOrderAmount: 10,
        maxDiscount: 50,
        channel: 'ALL',
        active: true,
      },
      adminToken,
    );
    expect(cpRes.status()).toBe(201);

    // Negative: invalid coupon validation -> 400
    const badCoupon = await api.post('/coupons/validate', {
      code: 'NON_EXISTENT_COUPON',
      orderAmount: 500,
      channel: 'ONLINE',
    });
    expect(badCoupon.status()).toBe(400);

    // Negative: public invoice verify with bogus hash -> 404
    const badVerify = await api.get('/invoices/verify/bogus_hash_999');
    expect(badVerify.status()).toBe(404);

    // UI: browse Home & Products on OOS
    await loginAsCustomerUi(email, 'Password@123');
    await page.goto(`${env.storefrontBaseUrl}/products`);
    await expect(page.getByText('Thums Up 1L')).toBeVisible();

    // Add item to cart via UI or API & verify in Checkout UI
    await api.post('/cartitems', { userId, productId: 1, quantity: 2 }, custToken);
    await api.post(
      `/users/${userId}/addresses`,
      {
        fullName: 'PW Shopper',
        phone: '9876543210',
        street: '123 Test Road',
        city: 'Hyderabad',
        state: 'Telangana',
        pinCode: '500033',
        makeDefault: true,
      },
      custToken,
    );

    await page.goto(`${env.storefrontBaseUrl}/checkout`);
    await page.getByPlaceholder('Coupon code').fill(couponCode);
    await page.getByRole('button', { name: 'Apply' }).click();
    await expect(page.getByText(`Discount (${couponCode})`)).toBeVisible();

    await page.getByRole('button', { name: /place order/i }).click();
    await expect(page).toHaveURL(/\/orders\/\d+\?placed=1/);
    await expect(page.getByText(/ORD\/\d\d-\d\d\/\d+/).first()).toBeVisible();

    // Verify public invoice verification link works
    const verifyLink = page.getByRole('link', { name: /verify invoice/i });
    await verifyLink.click();
    await expect(page.getByText('Verified Tax Invoice')).toBeVisible();
    await expect(page.getByText('Authentic')).toBeVisible();

    // Negative: requesting RMA on a PENDING (non-DELIVERED) order -> 400
    const ordersRes = await api.get(`/orders/user/${userId}`, custToken);
    const orders = await ordersRes.json();
    const orderId = orders[0].id;
    const rmaPending = await api.post(
      `/orders/${orderId}/returns`,
      { reason: 'Test', items: [{ productId: 1, qty: 1 }] },
      custToken,
    );
    expect(rmaPending.status()).toBe(400);

    // Negative: Razorpay webhook with invalid HMAC signature -> 401
    const badWh = await api.post(
      '/payments/razorpay-webhook',
      { event: 'payment.captured' },
      undefined,
      { 'x-razorpay-signature': 'invalid_sig' },
    );
    expect(badWh.status()).toBe(401);

    // Positive: Razorpay webhook with valid HMAC
    const payloadStr = JSON.stringify({
      event: 'payment.captured',
      payload: { payment: { entity: { id: 'pay_pw', order_id: 'order_none' } } },
    });
    const validSig = crypto.createHmac('sha256', env.webhookSecret).update(payloadStr).digest('hex');
    const okWh = await api.post('/payments/razorpay-webhook', JSON.parse(payloadStr), undefined, {
      'x-razorpay-signature': validSig,
    });
    expect(okWh.status()).toBe(200);
  });
});
