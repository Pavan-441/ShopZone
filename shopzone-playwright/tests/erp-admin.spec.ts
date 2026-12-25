import { test, expect } from '../src/fixtures';

test.describe('ERP Admin: Staff, Multi-Lang, E-Invoice/E-Way, GSTR-2A, Balance Sheet & SaaS Tenants @erp', () => {
  test('verifies staff RBAC, multi-language UI, E-Way > 50k, GSTR-2A reconcile, statements & SaaS tenants', async ({
    page,
    api,
    loginAsAdminUi,
    loginAsSuperAdminUi,
  }) => {
    const ts = Date.now();
    const { token: adminToken } = await api.loginAdmin();

    // 1. Staff creation + negative RBAC check (MANAGER cannot create ADMIN)
    const mgrEmail = `pw.mgr.${ts}@shopzone.com`;
    const mgrRes = await api.post(
      '/users/staff',
      { name: 'PW Manager', email: mgrEmail, password: 'Password@123', role: 'MANAGER' },
      adminToken,
    );
    expect(mgrRes.status()).toBe(201);
    const { token: mgrToken } = await api.loginAdmin(mgrEmail, 'Password@123');

    const badStaff = await api.post(
      '/users/staff',
      { name: 'Illegal Admin', email: `bad.${ts}@shopzone.com`, password: 'Password@123', role: 'ADMIN' },
      mgrToken,
    );
    expect(badStaff.status()).toBe(403);

    // Negative: MANAGER cannot change SaaS subscriptionPlan -> 403 Forbidden
    const badPlan = await api.put('/settings', { subscriptionPlan: 'SILVER' }, mgrToken);
    expect(badPlan.status()).toBe(403);

    // 2. Create a > ₹50,000 POS Bill to verify E-Way Bill & E-Invoice JSON
    const shRes = await api.post('/pos/shifts/open', { openingCash: 0 }, adminToken);
    const sh = await shRes.json();
    const bigBillRes = await api.post(
      '/pos/bills',
      {
        hold: false,
        customerName: 'Big Wholesale Buyer',
        buyerGstin: '36AABCS1429B1ZS',
        items: [{ productId: 1, qty: 1, unitPrice: 60000 }],
        payments: [{ method: 'UPI', amount: 60000 }],
      },
      adminToken,
    );
    expect(bigBillRes.status()).toBe(201);
    const bigBill = await bigBillRes.json();
    await api.post(`/pos/shifts/${sh.id}/close`, { actualCash: 0 }, adminToken);

    const einvRes = await api.get(`/analytics/einvoice/POS/${bigBill.id}`, adminToken);
    expect(einvRes.status()).toBe(200);
    const einv = await einvRes.json();
    expect(einv.ewayBillRequired).toBe(true);
    expect(einv.Version).toBe('1.1');

    // The government portal issues the e-way bill number; staff type it in.
    const ewayRes = await api.put(
      `/analytics/einvoice/POS/${bigBill.id}/numbers`,
      { ewayBillNo: '381000123456', vehicleNo: 'TS09AB1234' },
      adminToken,
    );
    expect(ewayRes.status()).toBe(200);
    expect((await ewayRes.json()).ewayBillNo).toBe('381000123456');

    // 3. GSTR-2A Auto-Reconcile positive & missing-in-books negative
    const recRes = await api.post(
      '/analytics/gstr2a/reconcile',
      {
        entries: [
          {
            supplierGstin: '36UNKNOWN9999Z1',
            supplierBillNo: `PORTAL-ONLY-${ts}`,
            taxableAmount: 1000,
            taxAmount: 180,
            totalAmount: 1180,
          },
        ],
      },
      adminToken,
    );
    expect(recRes.status()).toBe(201);
    const rec = await recRes.json();
    expect(rec.summary.missingInBooks).toBeGreaterThanOrEqual(1);

    // 4. UI: Multi-Language Switcher + Balance Sheet + Ledger Book + SaaS Tenants
    await loginAsAdminUi();
    await page.getByRole('button', { name: /^profile and settings/i }).click();
    const languages = page.getByRole('group', { name: 'Language' });
    await languages.getByRole('button', { name: 'తె' }).click();
    await languages.getByRole('button', { name: 'EN', exact: true }).click();

    await page.goto('/terminal/reports');
    await expect(page.getByRole('heading', { name: 'Balance Sheet', exact: true })).toBeVisible();
    await expect(page.getByText('Ledger Book & Statements')).toBeVisible();
    await expect(page.getByText('GSTR-2A / 2B Auto-Reconcile')).toBeVisible();

    await loginAsSuperAdminUi();
    await page.goto('/super-admin/tenants');
    await expect(page.getByText(/SaaS Tenant Stores/i)).toBeVisible();
  });
});
