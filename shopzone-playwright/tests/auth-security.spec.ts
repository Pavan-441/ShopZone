import { test, expect } from '../src/fixtures';

test.describe('Authentication, RBAC & Negative Security Cases @auth', () => {
  test('registers customer, logs in via UI, and enforces RBAC on protected endpoints', async ({ page, api }) => {
    const ts = Date.now();
    const email = `pw.auth.${ts}@example.com`;
    const { res: regRes, token: custToken, userId } = await api.registerCustomer('PW Auth User', email);
    expect(regRes.status()).toBe(201);

    // Negative: duplicate email registration -> 409 Conflict
    const dupRes = await api.post('/auth/register', {
      name: 'Dup User',
      email,
      password: 'Password@123',
    });
    expect(dupRes.status()).toBe(409);

    // Negative: wrong password -> 401 Unauthorized
    const badLogin = await api.post('/auth/login', { email, password: 'WrongPassword!' });
    expect(badLogin.status()).toBe(401);

    // Negative: unauthenticated access to protected endpoints -> 401
    expect((await api.get('/orders')).status()).toBe(401);
    expect((await api.get('/admin/khata')).status()).toBe(401);
    expect((await api.get('/pos/bills')).status()).toBe(401);

    // Negative: customer token cannot access admin endpoints -> 403 Forbidden
    expect((await api.get('/users', custToken)).status()).toBe(403);
    expect((await api.get('/admin/audit', custToken)).status()).toBe(403);

    // Negative: customer cannot read another user's orders/profile -> 403 Forbidden
    expect((await api.get(`/orders/user/${userId + 999}`, custToken)).status()).toBe(403);

    // Negative: tampered JWT -> 401
    expect((await api.get('/auth/me', `${custToken}tampered`)).status()).toBe(401);

    // Negative: UI admin login rejects customer credentials
    await page.goto('/admin/login');
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill('Password@123');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.locator('.alert.error')).toBeVisible();

    // Positive: UI customer login works
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(email);
    await page.locator('input[type="password"]').fill('Password@123');
    await page.getByRole('button', { name: /login|sign in|log in/i }).click();
    await expect(page).not.toHaveURL(/\/login$/);
  });
});
