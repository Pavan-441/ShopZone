import { test, expect } from '../src/fixtures';

const PASSWORD = 'Password@123';
const OWNER_PIN = '482915';
const STAFF_PIN = '736152';

test.describe('Custom role permissions @erp', () => {
  test('a role limits screens and API calls, can be switched off, and is only deleted when nobody has it', async ({ page, api }) => {
    test.setTimeout(90_000);
    const ts = Date.now();
    const locationEmail = `pw.roles.${ts}@shopzone.test`;
    const { token: superToken } = await api.loginAdmin();
    const created = await api.post(
      '/tenants',
      {
        storeName: `PW Roles ${ts}`,
        ownerName: 'PW Owner',
        ownerPasscode: OWNER_PIN,
        locationEmail,
        locationPassword: PASSWORD,
        subscriptionPlan: 'PREMIUM',
      },
      superToken,
    );
    expect(created.status()).toBe(201);

    const unlock = async (pin: string) => {
      await page.goto('/pos/login');
      await page.evaluate(() => localStorage.clear());
      await page.goto('/pos/login');
      await page.locator('input[type="email"]').fill(locationEmail);
      await page.locator('input[type="password"]').fill(PASSWORD);
      await page.getByRole('button', { name: /activate location|sign in/i }).click();
      await expect(page.getByRole('heading', { name: /enter your pin/i })).toBeVisible();
      await page.keyboard.type(pin);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/terminal(\/staff)?$/);
      return page.evaluate(() => localStorage.getItem('adminToken') ?? '');
    };

    // 1. The owner makes a role: products without Delete, purchases without purchase orders, billing without voids.
    const owner = await unlock(OWNER_PIN);
    await page.goto('/terminal/staff');
    await page.getByRole('button', { name: /create role/i }).first().click();
    const editor = page.getByRole('dialog');
    await editor.getByLabel('Role name *').fill('Stock Clerk');
    await editor.getByRole('button', { name: 'Create role' }).click();
    await expect(page.getByText('Choose at least one module')).toBeVisible();
    for (const name of ['POS Billing', 'Products', 'Purchases']) {
      await editor.getByRole('checkbox', { name, exact: true }).check();
    }
    await editor.getByRole('checkbox', { name: 'Products: Delete' }).uncheck();
    await editor.getByRole('checkbox', { name: 'Bills and shifts: Approve' }).uncheck();
    await editor.getByRole('checkbox', { name: 'Purchase orders: View' }).uncheck();
    await expect(editor.getByRole('checkbox', { name: 'Purchase orders: Create' })).not.toBeChecked();
    await expect(editor.getByText('(15 of 20)')).toBeVisible();
    await editor.getByRole('button', { name: 'Create role' }).click();
    const roleRow = page.getByRole('row').filter({ hasText: 'Stock Clerk' }).last();
    await expect(roleRow).toContainText('15 of 20');

    const [role] = await (await api.get('/users/roles', owner)).json();
    expect(role.permissions.operations).not.toContain('product.delete');
    const product = await (
      await api.post('/products', { name: `PW Soap ${ts}`, price: 40, category: 'Test', initialStock: 20, initialCost: 20 }, owner)
    ).json();
    const hired = await api.post('/users/staff', { name: 'PW Clerk', passcode: STAFF_PIN, role: 'MANAGER', customRoleId: role.id }, owner);
    expect(hired.status()).toBe(201);
    const clerkId = (await hired.json()).id as number;

    // 2. The clerk sees only what the role allows, and the API refuses the rest.
    const clerk = await unlock(STAFF_PIN);
    await page.goto('/terminal/products');
    const productRow = page.getByRole('row').filter({ hasText: `PW Soap ${ts}` });
    await expect(productRow.getByRole('button', { name: 'Edit' })).toBeVisible();
    await expect(productRow.getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await page.goto('/terminal/purchases');
    await expect(page.getByRole('button', { name: /purchase bills \/ grn/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /purchase orders/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /new po/i })).toHaveCount(0);
    await page.goto('/terminal/promos');
    await expect(page.getByText('Module Access Restricted')).toBeVisible();

    const status = async (call: ReturnType<typeof api.get>) => (await call).status();
    expect(await status(api.put(`/products/${product.id}/online`, { showOnline: false }, clerk))).toBe(200);
    expect(await status(api.delete(`/products/${product.id}`, clerk))).toBe(403);
    expect(await status(api.get('/purchases/orders', clerk))).toBe(403);
    expect(await status(api.get('/coupons', clerk))).toBe(403);
    expect(await status(api.put('/settings', { storeName: 'Changed' }, clerk))).toBe(403);
    // No way around the role: not by dropping it, not through a new account.
    expect(await status(api.put(`/users/${clerkId}/status`, { customRoleId: null }, clerk))).toBe(403);
    expect(await status(api.post('/users/staff', { name: 'Second me', passcode: '918273', role: 'MANAGER' }, clerk))).toBe(403);

    // 3. A held bill can be discarded with ordinary billing; voiding a completed one needs its own permission.
    expect(await status(api.post('/pos/shifts/open', { openingCash: 0 }, clerk))).toBe(201);
    const bill = { items: [{ productId: product.id, qty: 1, unitPrice: 40 }] };
    const held = await (await api.post('/pos/bills', { ...bill, hold: true }, clerk)).json();
    expect(await status(api.post(`/pos/bills/${held.id}/void`, {}, clerk))).toBe(201);
    const sold = await api.post('/pos/bills', { ...bill, hold: false, payments: [{ method: 'CASH', amount: 40 }] }, clerk);
    expect(sold.status()).toBe(201);
    const soldId = (await sold.json()).id as number;
    expect(await status(api.post(`/pos/bills/${soldId}/void`, {}, clerk))).toBe(403);
    await page.goto('/terminal/pos');
    await page.getByRole('button', { name: /recent bills/i }).click();
    const billRow = page.getByRole('dialog').getByRole('row').filter({ hasText: 'COMPLETED' });
    await expect(billRow.getByRole('button', { name: 'Exchange' })).toBeVisible();
    await expect(billRow.getByRole('button', { name: 'Void' })).toHaveCount(0);

    // 4. Switched off, the role opens nothing. In use, it cannot be deleted or given to anyone while off.
    await unlock(OWNER_PIN);
    await page.goto('/terminal/staff');
    page.on('dialog', (dialog) => void dialog.accept());
    await expect(roleRow.getByRole('button', { name: 'Delete' })).toBeDisabled();
    expect(await status(api.delete(`/users/roles/${role.id}`, owner))).toBe(409);
    await roleRow.getByRole('switch').click();
    await expect(roleRow.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    expect(await status(api.put(`/products/${product.id}/online`, { showOnline: true }, clerk))).toBe(403);
    expect(await status(api.get('/pos/bills', clerk))).toBe(403);
    expect(await status(api.put(`/users/${clerkId}/status`, { customRoleId: role.id }, owner))).toBe(409);
    await roleRow.getByRole('switch').click();
    await expect(roleRow.getByRole('switch')).toHaveAttribute('aria-checked', 'true');
    expect(await status(api.put(`/products/${product.id}/online`, { showOnline: true }, clerk))).toBe(200);

    // 5. Once nobody has it, it can go; the clerk is back to an ordinary manager.
    expect(await status(api.put(`/users/${clerkId}/status`, { customRoleId: null }, owner))).toBe(200);
    await page.reload();
    await roleRow.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText('No custom roles yet')).toBeVisible();
    expect(await status(api.post(`/pos/bills/${soldId}/void`, {}, clerk))).toBe(201);
  });
});
