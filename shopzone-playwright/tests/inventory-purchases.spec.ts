import { test, expect } from '../src/fixtures';

test.describe('Inventory FEFO, Multi-Unit Conversion & Suppliers/Purchases @inventory', () => {
  test('verifies FEFO oversell protection, negative stock adjust, multi-unit GRN & supplier ledger', async ({
    api,
  }) => {
    const ts = Date.now();
    const { token: adminToken } = await api.loginAdmin();

    // 1. Create a product with Multi-Unit (1 BOX = 10 PCS) & initialStock 5
    const pRes = await api.post(
      '/products',
      {
        name: `PW Biscuit ${ts}`,
        price: 20,
        wholesalePrice: 16,
        minB2bQty: 10,
        sku: `PWB-${ts}`,
        unit: 'PCS',
        secondaryUnit: 'BOX',
        conversionFactor: 10,
        reorderLevel: 5,
        initialStock: 5,
        gstRate: 5,
      },
      adminToken,
    );
    expect(pRes.status()).toBe(201);
    const prod = await pRes.json();

    // Negative: adjust stock below 0 -> 400 Bad Request
    const batches = await (await api.get(`/inventory/batches?productId=${prod.id}`, adminToken)).json();
    const badAdj = await api.post(
      '/inventory/adjust',
      { batchId: batches[0].id, qtyDelta: -999, notes: 'Too much' },
      adminToken,
    );
    expect(badAdj.status()).toBe(400);

    // 2. Create Supplier + PO + Purchase Bill using SECONDARY unit (2 BOX + 1 free BOX = 30 PCS!)
    const supRes = await api.post(
      '/suppliers',
      { name: `PW Dist ${ts}`, phone: '9849055555', stateCode: '36' },
      adminToken,
    );
    expect(supRes.status()).toBe(201);
    const sup = await supRes.json();

    const billRes = await api.post(
      '/purchases/bills',
      {
        supplierId: sup.id,
        supplierBillNo: `GRN-${ts}`,
        paidAmount: 0,
        items: [
          {
            productId: prod.id,
            batchNumber: `B-${ts}`,
            qty: 2,
            freeQty: 1,
            unitMode: 'SECONDARY',
            purchaseRate: 150,
            mrp: 200,
            sellingPrice: 20,
            gstRate: 5,
          },
        ],
      },
      adminToken,
    );
    expect(billRes.status()).toBe(201);

    // Available stock should now be 5 + 30 = 35 PCS
    const updatedProd = await (await api.get(`/products/${prod.id}`)).json();
    expect(updatedProd.availableStock).toBe(35);

    // Negative: adding 500 PCS (> 35 available) to cart -> 400/409 rejected
    const cust = await api.registerCustomer('PW Buyer', `pw.buy.${ts}@example.com`);
    const badCart = await api.post('/cartitems', { userId: cust.userId, productId: prod.id, quantity: 500 }, cust.token);
    expect([400, 409]).toContain(badCart.status());

    // Negative: add 30 PCS to cart, adjust stock down by 10, then checkout -> 409 Conflict
    expect((await api.post('/cartitems', { userId: cust.userId, productId: prod.id, quantity: 30 }, cust.token)).status()).toBe(201);
    const allBatches = await (await api.get(`/inventory/batches?productId=${prod.id}`, adminToken)).json();
    const grnBatch = allBatches.find((b: { batchNumber: string }) => b.batchNumber === `B-${ts}`);
    await api.post('/inventory/adjust', { batchId: grnBatch.id, qtyDelta: -10, notes: 'Shrinkage before checkout' }, adminToken);

    const oversell = await api.post(
      '/orders',
      {
        userId: cust.userId,
        shippingAddress: 'Hyderabad - 500033',
        contactPhone: '9876543210',
        paymentMethod: 'COD',
      },
      cust.token,
    );
    expect(oversell.status()).toBe(409);

    // Verify supplier ledger has payable balance > 0
    const ledger = await (await api.get(`/suppliers/${sup.id}/ledger`, adminToken)).json();
    expect(ledger.supplier.currentPayable).toBeGreaterThan(0);
  });
});
