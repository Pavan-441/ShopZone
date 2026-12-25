import { test, expect } from '../src/fixtures';

test.describe('POS Terminal E2E: Shifts, Shop Profiles, Multi-Unit, Partial Baaki, Edit Bill & Thermal/A4 @pos', () => {
  test('exercises full POS lifecycle including negative cases', async ({ page, api, loginAsAdminUi }) => {
    const ts = Date.now();
    const { token: adminToken } = await api.loginAdmin();

    // Ensure no leftover open shift
    const curShiftTxt = await (await api.get('/pos/shifts/current', adminToken)).text();
    const curShift = curShiftTxt ? JSON.parse(curShiftTxt) : null;
    if (curShift?.id) {
      await api.post(`/pos/shifts/${curShift.id}/close`, { actualCash: curShift.expectedCash ?? curShift.openingCash }, adminToken);
    }

    // Negative: creating a POS bill without an open shift -> 409 Conflict
    const noShiftBill = await api.post(
      '/pos/bills',
      { items: [{ productId: 1, qty: 1 }], payments: [{ method: 'CASH', amount: 48 }] },
      adminToken,
    );
    expect(noShiftBill.status()).toBe(409);

    // Negative: wholesale shop profile without GSTIN -> 400 Bad Request
    const badProfile = await api.post(
      '/pos/customers',
      { name: 'No GST', businessName: 'Wholesale Co', phone: '9849000001', isWholesale: true },
      adminToken,
    );
    expect(badProfile.status()).toBe(400);

    // Positive: small shop without email/GSTIN -> 201 Created
    const smallShopRes = await api.post(
      '/pos/customers',
      { name: 'Suresh', businessName: `Suresh Kirana ${ts}`, phone: '9849000002', isWholesale: false, creditLimit: 5000 },
      adminToken,
    );
    expect(smallShopRes.status()).toBe(201);
    const smallShop = await smallShopRes.json();

    // UI: Login to Terminal and open POS
    await loginAsAdminUi();
    await page.goto('/terminal/pos');

    // Open Shift via UI
    await page.getByRole('button', { name: /open shift/i }).first().click();
    await page.locator('.modal button[type="submit"]').click();
    await expect(page.getByText(/Shift #\d+ Open/i).first()).toBeVisible();

    // Negative: partial payment on Walk-in (without customer profile) -> error toast
    await page.getByRole('button', { name: /list view/i }).click();
    await page.getByRole('button', { name: '+ Add' }).first().click();

    // Verify 100% settlement defaulted and test manual partial Baaki on Walk-in negative
    const payInput = page.locator('input[type="number"][step="0.01"]').last();
    await payInput.fill('10');
    await page.getByRole('button', { name: /complete & print \[f9\]/i }).click();
    await expect(page.getByText(/select a shop \/ customer profile/i)).toBeVisible();

    // Select Shop Profile & complete partial Baaki bill
    await page.getByRole('button', { name: /shop \/ wholesale/i }).click();
    await page.getByPlaceholder(/search shop name/i).fill(`Suresh Kirana ${ts}`);
    await page.getByRole('button', { name: new RegExp(`Suresh Kirana ${ts}`) }).click();

    await payInput.fill('10');
    await expect(page.getByText('Remaining Balance', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: /complete & print \[f9\]/i }).click();

    // Receipt Modal opens with Thermal 80mm & A4 Invoice toggle + WhatsApp share
    await expect(page.getByText(/80mm Thermal Receipt|A4 Tax Invoice/)).toBeVisible();
    await expect(page.getByRole('link', { name: /share on whatsapp/i })).toBeVisible();
    await page.getByRole('button', { name: 'A4 Invoice' }).click();
    await expect(page.getByText('TAX INVOICE', { exact: true })).toBeVisible();
    await page.locator('.modal .icon-btn').first().click();

    // Verify Edit Bill after generation
    await page.getByRole('button', { name: 'Recent bills' }).click();
    await page.getByRole('button', { name: 'Edit' }).first().click();
    await expect(page.getByRole('heading', { name: /Editing POS\// })).toBeVisible();
    await page.getByRole('button', { name: '+ Add' }).first().click();
    await page.getByRole('button', { name: '100%', exact: true }).click();
    await page.getByRole('button', { name: /update & print/i }).click();
    await expect(page.getByText(/80mm Thermal Receipt|A4 Tax Invoice/)).toBeVisible();
    await page.locator('.modal .icon-btn').first().click();

    // Close shift via API cleanup
    const openShiftTxt = await (await api.get('/pos/shifts/current', adminToken)).text();
    const openShift = openShiftTxt ? JSON.parse(openShiftTxt) : null;
    if (openShift?.id) {
      await api.post(`/pos/shifts/${openShift.id}/close`, { actualCash: openShift.expectedCash ?? 1000 }, adminToken);
    }

    expect(smallShop.id).toBeGreaterThan(0);
  });

  test('charges MRP until a shop is chosen, keeps held bills behind a button, and drops switched-off products', async ({ page, api, loginAsAdminUi }) => {
    const ts = Date.now();
    const { token } = await api.loginAdmin();
    const name = `PW Shampoo ${ts}`;
    const shopName = `PW Traders ${ts}`;
    const product = await (
      await api.post(
        '/products',
        { name, price: 13, mrp: 15, wholesalePrice: 12.5, minB2bQty: 10, gstRate: 5, reorderLevel: 5, initialStock: 4, initialCost: 11 },
        token,
      )
    ).json();
    await api.post('/pos/customers', { name: 'Ramesh', businessName: shopName, phone: '9849000003', isWholesale: true, gstin: '36AABCS1429B1ZS' }, token);
    const current = await (await api.get('/pos/shifts/current', token)).text();
    const opened = current ? null : await (await api.post('/pos/shifts/open', { openingCash: 0 }, token)).json();

    await loginAsAdminUi();
    await page.goto('/terminal/pos');
    const search = page.getByPlaceholder(/scan barcode/i);
    const rate = page.locator('aside input[type="number"][step="0.01"]').first();

    // Four left with a reorder level of five: low stock.
    await search.fill(name);
    await expect(page.getByRole('img', { name: 'Low stock: 4 left' })).toBeVisible();
    await page.getByRole('button', { name }).click();
    await expect(rate).toHaveValue('15');

    // The wholesale button alone changes nothing; the shop's own rate comes with the shop.
    await page.getByRole('button', { name: /shop \/ wholesale/i }).click();
    await expect(rate).toHaveValue('15');
    await page.getByPlaceholder(/search shop name/i).fill(shopName);
    await page.getByRole('button', { name: new RegExp(shopName) }).click();
    await expect(rate).toHaveValue('12.5');

    // A held bill is reached through its button, and opens again with its shop and rate.
    await page.getByRole('button', { name: /^hold/i }).click();
    await expect(page.getByText(/bill HOLD-\w+ held/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /^HOLD-/ })).toHaveCount(0);
    await page.getByRole('button', { name: /held bills/i }).click();
    const heldRow = page.getByRole('row', { name: new RegExp(shopName) });
    await heldRow.getByRole('button', { name: 'Recall' }).click();
    await expect(page.locator('aside').getByText(shopName).first()).toBeVisible();
    await expect(rate).toHaveValue('12.5');
    await page.getByRole('button', { name: /held bills/i }).click();
    await heldRow.getByRole('button', { name: 'Discard' }).click();
    await expect(heldRow).toHaveCount(0);

    // Switched off: gone from the list and the counter, and still there to switch on again.
    await page.goto('/terminal/products');
    await page.getByPlaceholder(/search products/i).fill(name);
    const sell = page.getByRole('switch', { name: `Sell ${name}` });
    await sell.click();
    await expect(sell).toHaveCount(0);
    await page.getByRole('button', { name: /^switched off/i }).click();
    await expect(sell).toHaveAttribute('aria-checked', 'false');
    await page.goto('/terminal/pos');
    const looked = page.waitForResponse((res) => res.url().includes('/pos/lookup'));
    await search.fill(name);
    await looked;
    await expect(page.getByRole('button', { name })).toHaveCount(0);

    // Leave the counter as it was found.
    await api.delete(`/products/${product.id}`, token);
    if (opened) await api.post(`/pos/shifts/${opened.id}/close`, { actualCash: 0 }, token);
  });
});
