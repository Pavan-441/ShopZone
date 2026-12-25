import { test, expect } from '../src/fixtures';

test.describe('Renewal requests: owner asks, Super Admin accepts or declines @erp', () => {
  test('declines with a reason, then accepts once and extends the plan by the requested days', async ({
    page,
    api,
    loginAsSuperAdminUi,
  }) => {
    const ts = Date.now();
    const storeName = `PW Renewal ${ts}`;
    const locationEmail = `pw.renewal.${ts}@shopzone.test`;
    const pin = '482915';
    const { token: superToken } = await api.loginAdmin();

    const created = await api.post(
      '/tenants',
      { storeName, ownerName: 'PW Owner', ownerPasscode: pin, locationEmail, locationPassword: 'Password@123' },
      superToken,
    );
    expect(created.status()).toBe(201);
    const storeId = (await created.json()).store.id as number;
    const expiry = async () => {
      const stores = await (await api.get('/tenants', superToken)).json();
      return Date.parse(stores.find((s: { id: number }) => s.id === storeId).planExpiresAt);
    };
    const firstExpiry = await expiry();

    const openOwnerSettings = async () => {
      await page.goto('/pos/login');
      await page.evaluate(() => localStorage.clear());
      await page.goto('/pos/login');
      await page.locator('input[type="email"]').fill(locationEmail);
      await page.locator('input[type="password"]').fill('Password@123');
      await page.getByRole('button', { name: /activate location|sign in/i }).click();
      await expect(page.getByRole('heading', { name: /enter your pin/i })).toBeVisible();
      await page.keyboard.type(pin);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/terminal(\/staff)?$/);
      await page.goto('/terminal/settings');
    };
    const openRequest = async () => {
      await page.goto('/super-admin/login');
      await page.evaluate(() => localStorage.clear());
      await loginAsSuperAdminUi();
      await page.goto('/super-admin/messages');
      return page.getByRole('row').filter({ hasText: storeName }).first();
    };

    // 1. The owner asks, then adds the payment reference to the same request.
    await openOwnerSettings();
    await page.getByRole('button', { name: /request renewal/i }).click();
    await expect(page.getByText(/renewal for 30 days requested/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /add payment reference/i })).toBeDisabled();
    await page.getByLabel(/bank reference/i).fill('UTR-PW-1');
    await page.getByRole('button', { name: /add payment reference/i }).click();
    await expect(page.getByText(/payment reference UTR-PW-1/i)).toBeVisible();
    const ownerToken = await page.evaluate(() => localStorage.getItem('adminToken') ?? '');

    // 2. Decline: the store keeps its expiry, and a store owner cannot decide a request.
    let row = await openRequest();
    await expect(row).toContainText('UTR-PW-1');
    const messages = await (await api.get('/contact', superToken)).json();
    const own = messages.filter((m: { requestStoreId: number }) => m.requestStoreId === storeId);
    expect(own).toHaveLength(1);
    expect((await api.post(`/tenants/renewal-requests/${own[0].id}/accept`, undefined, ownerToken)).status()).toBe(403);
    await row.getByRole('button', { name: 'Decline' }).click();
    await page.getByLabel(/reason for the store owner/i).fill('No payment received');
    await page.getByRole('button', { name: 'Decline request' }).click();
    await expect(row).toContainText('Declined');
    expect(await expiry()).toBe(firstExpiry);

    // 3. The owner sees the reason and can ask again straight away.
    await openOwnerSettings();
    await expect(page.getByText(/reason: No payment received/i)).toBeVisible();
    await page.getByRole('button', { name: /request renewal/i }).click();
    await expect(page.getByText(/renewal for 30 days requested/i)).toBeVisible();

    // 4. Accept: 30 days are added once.
    row = await openRequest();
    await row.getByRole('button', { name: 'Accept' }).click();
    await page.getByRole('button', { name: /accept and add 30 days/i }).click();
    await expect(row).toContainText('Accepted');
    const extended = await expiry();
    expect(Math.round((extended - firstExpiry) / 86_400_000)).toBe(30);

    const all = await (await api.get('/contact', superToken)).json();
    const accepted = all.find(
      (m: { requestStoreId: number; requestStatus: string }) =>
        m.requestStoreId === storeId && m.requestStatus === 'ACCEPTED',
    );
    expect((await api.post(`/tenants/renewal-requests/${accepted.id}/accept`, undefined, superToken)).status()).toBe(409);
    expect(await expiry()).toBe(extended);

    // 5. The owner sees that it was accepted.
    await openOwnerSettings();
    await expect(page.getByText(/last renewal request was accepted/i)).toBeVisible();
  });
});
