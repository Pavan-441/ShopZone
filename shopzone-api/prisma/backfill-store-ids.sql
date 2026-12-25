-- For databases older than the `0_init` migration. Run once, right after the upgrade that adds the `store_id` columns
-- (they default to 1).
--
-- Purchase orders, purchase bills and stock movements did not record which store they belong to. This copies
-- the store from the row each of them hangs off, so data that already belongs to stores 2, 3 ... stays there
-- instead of being counted as store 1's.
--
-- Safe to run more than once. Back up the database first (see the README, "Upgrading a database from before the migrations").

UPDATE purchase_orders po
JOIN suppliers s ON s.id = po.supplier_id
SET po.store_id = s.store_id;

UPDATE purchase_bills pb
JOIN suppliers s ON s.id = pb.supplier_id
SET pb.store_id = s.store_id;

UPDATE stock_movements sm
JOIN products p ON p.id = sm.product_id
SET sm.store_id = p.store_id;

-- Check: every one of these should return 0 rows.
SELECT 'purchase_orders without a matching supplier store' AS problem, COUNT(*) AS n
FROM purchase_orders po JOIN suppliers s ON s.id = po.supplier_id WHERE po.store_id <> s.store_id
UNION ALL
SELECT 'purchase_bills without a matching supplier store', COUNT(*)
FROM purchase_bills pb JOIN suppliers s ON s.id = pb.supplier_id WHERE pb.store_id <> s.store_id
UNION ALL
SELECT 'stock_movements without a matching product store', COUNT(*)
FROM stock_movements sm JOIN products p ON p.id = sm.product_id WHERE sm.store_id <> p.store_id;
