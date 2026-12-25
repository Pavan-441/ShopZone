// One-off tool: gives products that have never had a batch an OPENING batch, and fills in a missing SKU or MRP.
//
// The API used to do this by itself at every start, which put 50 imaginary units on any product added before its first
// delivery. Now nothing happens unless you run this and name a quantity.
//
//   node prisma/backfill-opening-stock.js --store 2 --qty 50            lists what would change (nothing is written)
//   node prisma/backfill-opening-stock.js --store 2 --qty 50 --apply    writes it
require('dotenv').config({ quiet: true });
const { PrismaClient } = require('@prisma/client');

const option = (name) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : undefined;
};
const apply = process.argv.includes('--apply');
const store = Number(option('store'));
const qty = Number(option('qty') ?? 0);

async function main() {
  if (!Number.isInteger(store) || store < 1 || !Number.isInteger(qty) || qty < 0) {
    throw new Error('Usage: node prisma/backfill-opening-stock.js --store <id> --qty <units> [--apply]');
  }
  const prisma = new PrismaClient();
  try {
    const products = await prisma.product.findMany({
      where: { active: true, storeId: BigInt(store) },
      include: { _count: { select: { batches: true } } },
      orderBy: { id: 'asc' },
    });
    let changed = 0;
    for (const p of products) {
      const patch = {
        ...(p.sku ? {} : { sku: `SZ-${p.id}` }),
        ...(p.mrp === null ? { mrp: p.price } : {}),
      };
      const needsBatch = qty > 0 && p._count.batches === 0;
      if (Object.keys(patch).length === 0 && !needsBatch) continue;
      changed += 1;
      console.log(`product #${p.id}: ${[...Object.keys(patch).map((k) => `set ${k}`), ...(needsBatch ? [`add OPENING batch of ${qty}`] : [])].join(', ')}`);
      if (!apply) continue;
      await prisma.$transaction(async (tx) => {
        if (Object.keys(patch).length > 0) await tx.product.update({ where: { id: p.id }, data: patch });
        if (!needsBatch) return;
        const batch = await tx.productBatch.create({
          data: { productId: p.id, storeId: p.storeId, batchNumber: 'OPENING', purchaseRate: p.price.mul(0.75).toDecimalPlaces(2), mrp: p.mrp ?? p.price, sellingPrice: p.price, initialQty: qty, availableQty: qty },
        });
        await tx.stockMovement.create({
          data: { storeId: p.storeId, productId: p.id, batchId: batch.id, movementType: 'OPENING', qtyDelta: qty, balanceAfter: qty, referenceType: 'ADJUSTMENT', notes: 'Opening stock backfill' },
        });
      });
    }
    console.log(`${changed} product(s) ${apply ? 'changed' : 'would change; add --apply to write'}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
