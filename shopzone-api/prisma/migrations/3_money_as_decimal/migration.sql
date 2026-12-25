-- AlterTable
ALTER TABLE `user` MODIFY `credit_limit` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `current_balance` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `products` MODIFY `price` DECIMAL(14, 4) NOT NULL,
    MODIFY `wholesale_price` DECIMAL(14, 4) NULL,
    MODIFY `gst_rate` DECIMAL(6, 3) NOT NULL DEFAULT 0,
    MODIFY `mrp` DECIMAL(14, 4) NULL;

-- AlterTable
ALTER TABLE `product_batches` MODIFY `purchase_rate` DECIMAL(14, 4) NOT NULL,
    MODIFY `mrp` DECIMAL(14, 4) NOT NULL,
    MODIFY `selling_price` DECIMAL(14, 4) NOT NULL,
    MODIFY `clearance_discount_pct` DECIMAL(6, 3) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `orders` MODIFY `subtotal_amount` DECIMAL(14, 2) NULL,
    MODIFY `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `cgst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `sgst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `igst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `round_off` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `total_amount` DECIMAL(14, 2) NOT NULL;

-- AlterTable
ALTER TABLE `order_items` MODIFY `product_price` DECIMAL(14, 4) NOT NULL,
    MODIFY `gst_rate` DECIMAL(6, 3) NOT NULL DEFAULT 0,
    MODIFY `taxable_amount` DECIMAL(14, 2) NULL,
    MODIFY `tax_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `subtotal` DECIMAL(14, 2) NOT NULL,
    MODIFY `cost_price_snapshot` DECIMAL(14, 4) NULL;

-- AlterTable
ALTER TABLE `order_item_batch_allocations` MODIFY `unit_cost` DECIMAL(14, 4) NOT NULL;

-- AlterTable
ALTER TABLE `suppliers` MODIFY `current_payable` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `purchase_orders` MODIFY `total_estimated` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `purchase_order_items` MODIFY `expected_rate` DECIMAL(14, 4) NOT NULL;

-- AlterTable
ALTER TABLE `purchase_bills` MODIFY `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `cgst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `sgst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `igst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `total_amount` DECIMAL(14, 2) NOT NULL,
    MODIFY `paid_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `purchase_bill_items` MODIFY `purchase_rate` DECIMAL(14, 4) NOT NULL,
    MODIFY `mrp` DECIMAL(14, 4) NOT NULL,
    MODIFY `selling_price` DECIMAL(14, 4) NOT NULL,
    MODIFY `gst_rate` DECIMAL(6, 3) NOT NULL DEFAULT 0,
    MODIFY `tax_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `line_total` DECIMAL(14, 2) NOT NULL;

-- AlterTable
ALTER TABLE `party_ledgers` MODIFY `amount` DECIMAL(14, 2) NOT NULL,
    MODIFY `balance_after` DECIMAL(14, 2) NOT NULL;

-- AlterTable
ALTER TABLE `store_settings` MODIFY `monthly_rent` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `coupons` MODIFY `value` DECIMAL(14, 2) NOT NULL,
    MODIFY `min_order_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `max_discount` DECIMAL(14, 2) NULL;

-- AlterTable
ALTER TABLE `scheme_rules` MODIFY `discount_pct` DECIMAL(6, 3) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `pos_shifts` MODIFY `opening_cash` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `expected_cash` DECIMAL(14, 2) NULL,
    MODIFY `actual_cash` DECIMAL(14, 2) NULL,
    MODIFY `variance` DECIMAL(14, 2) NULL;

-- AlterTable
ALTER TABLE `pos_bills` MODIFY `subtotal` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `cgst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `sgst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `igst_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `round_off` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `total_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `paid_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `due_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `total_cost` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `pos_bill_items` MODIFY `mrp` DECIMAL(14, 4) NULL,
    MODIFY `unit_price` DECIMAL(14, 4) NOT NULL,
    MODIFY `discount_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `gst_rate` DECIMAL(6, 3) NOT NULL DEFAULT 0,
    MODIFY `taxable_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `tax_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0,
    MODIFY `line_total` DECIMAL(14, 2) NOT NULL,
    MODIFY `unit_cost` DECIMAL(14, 4) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `pos_payments` MODIFY `amount` DECIMAL(14, 2) NOT NULL;

-- AlterTable
ALTER TABLE `return_requests` MODIFY `refund_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `return_items` MODIFY `refund_line_amount` DECIMAL(14, 2) NOT NULL DEFAULT 0;

