-- CreateTable
CREATE TABLE `user` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `email` VARCHAR(255) NULL,
    `name` VARCHAR(50) NOT NULL,
    `password` VARCHAR(255) NULL,
    `passcode_hash` VARCHAR(255) NULL,
    `role` VARCHAR(20) NOT NULL DEFAULT 'CUSTOMER',
    `active` BOOLEAN NOT NULL DEFAULT true,
    `credit_limit` DOUBLE NOT NULL DEFAULT 0,
    `current_balance` DOUBLE NOT NULL DEFAULT 0,
    `business_name` VARCHAR(150) NULL,
    `gstin` VARCHAR(15) NULL,
    `phone` VARCHAR(20) NULL,
    `address` VARCHAR(300) NULL,
    `state_code` VARCHAR(2) NULL DEFAULT '36',
    `custom_role_id` BIGINT NULL,

    UNIQUE INDEX `user_store_id_email_key`(`store_id`, `email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `custom_roles` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `name` VARCHAR(80) NOT NULL,
    `description` VARCHAR(200) NULL,
    `permissions_json` TEXT NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `custom_roles_store_id_name_key`(`store_id`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `products` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `category` VARCHAR(255) NULL,
    `description` VARCHAR(255) NULL,
    `image_url` VARCHAR(255) NULL,
    `name` VARCHAR(255) NULL,
    `price` DOUBLE NOT NULL,
    `wholesale_price` DOUBLE NULL,
    `min_b2b_qty` INTEGER NOT NULL DEFAULT 1,
    `sku` VARCHAR(50) NULL,
    `barcode` VARCHAR(64) NULL,
    `unit` VARCHAR(20) NOT NULL DEFAULT 'PCS',
    `secondary_unit` VARCHAR(20) NULL,
    `conversion_factor` INTEGER NOT NULL DEFAULT 1,
    `pack_size` INTEGER NOT NULL DEFAULT 1,
    `hsn_code` VARCHAR(12) NULL,
    `gst_rate` DOUBLE NOT NULL DEFAULT 0,
    `tax_inclusive` BOOLEAN NOT NULL DEFAULT true,
    `mrp` DOUBLE NULL,
    `reorder_level` INTEGER NOT NULL DEFAULT 10,
    `track_expiry` BOOLEAN NOT NULL DEFAULT false,
    `preferred_supplier_id` BIGINT NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `products_preferred_supplier_id_idx`(`preferred_supplier_id`),
    UNIQUE INDEX `products_store_id_sku_key`(`store_id`, `sku`),
    UNIQUE INDEX `products_store_id_barcode_key`(`store_id`, `barcode`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_batches` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `product_id` BIGINT NOT NULL,
    `batch_number` VARCHAR(50) NOT NULL,
    `mfg_date` DATE NULL,
    `expiry_date` DATE NULL,
    `rack_location` VARCHAR(40) NULL,
    `purchase_rate` DOUBLE NOT NULL,
    `mrp` DOUBLE NOT NULL,
    `selling_price` DOUBLE NOT NULL,
    `initial_qty` INTEGER NOT NULL,
    `available_qty` INTEGER NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `is_clearance` BOOLEAN NOT NULL DEFAULT false,
    `clearance_discount_pct` DOUBLE NOT NULL DEFAULT 0,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `product_batches_product_id_status_expiry_date_available_qty_idx`(`product_id`, `status`, `expiry_date`, `available_qty`),
    UNIQUE INDEX `product_batches_product_id_batch_number_key`(`product_id`, `batch_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cart` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NULL,

    INDEX `FKl70asp4l4w0jmbm1tqyofho4o`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cart_item` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `cart_id` BIGINT NULL,
    `product_id` BIGINT NULL,
    `quantity` INTEGER NOT NULL,

    INDEX `FK1uobyhgl1wvgt1jpccia8xxs3`(`cart_id`),
    INDEX `FKqkqmvkmbtiaqn2nfqf25ymfs2`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `addresses` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `city` VARCHAR(80) NOT NULL,
    `is_default` BIT(1) NOT NULL DEFAULT false,
    `full_name` VARCHAR(100) NOT NULL,
    `phone` VARCHAR(15) NOT NULL,
    `pin_code` VARCHAR(10) NOT NULL,
    `state` VARCHAR(80) NOT NULL,
    `street` VARCHAR(300) NOT NULL,
    `user_id` BIGINT NOT NULL,

    INDEX `FKr1tcj8kqft8gecp5kmnarw7cs`(`user_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `orders` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `order_number` VARCHAR(30) NULL,
    `channel` VARCHAR(20) NOT NULL DEFAULT 'B2C',
    `contact_phone` VARCHAR(20) NOT NULL,
    `order_date` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `subtotal_amount` DOUBLE NULL,
    `discount_amount` DOUBLE NOT NULL DEFAULT 0,
    `coupon_code` VARCHAR(40) NULL,
    `cgst_amount` DOUBLE NOT NULL DEFAULT 0,
    `sgst_amount` DOUBLE NOT NULL DEFAULT 0,
    `igst_amount` DOUBLE NOT NULL DEFAULT 0,
    `round_off` DOUBLE NOT NULL DEFAULT 0,
    `total_amount` DOUBLE NOT NULL,
    `buyer_gstin` VARCHAR(15) NULL,
    `place_of_supply_state_code` VARCHAR(2) NOT NULL DEFAULT '36',
    `verification_hash` VARCHAR(64) NULL,
    `irn` VARCHAR(64) NULL,
    `ack_no` VARCHAR(30) NULL,
    `eway_bill_no` VARCHAR(30) NULL,
    `vehicle_no` VARCHAR(20) NULL,
    `transport_distance_km` INTEGER NULL,
    `order_status` VARCHAR(255) NOT NULL DEFAULT 'PENDING',
    `payment_id` VARCHAR(255) NULL,
    `payment_method` VARCHAR(255) NOT NULL,
    `payment_status` VARCHAR(255) NOT NULL DEFAULT 'PENDING',
    `razorpay_order_id` VARCHAR(255) NULL,
    `shipping_address` VARCHAR(500) NOT NULL,
    `user_id` BIGINT NOT NULL,
    `cancellation_reason` VARCHAR(300) NULL,
    `cancelled_at` DATETIME(6) NULL,

    UNIQUE INDEX `orders_verification_hash_key`(`verification_hash`),
    UNIQUE INDEX `orders_payment_id_key`(`payment_id`),
    UNIQUE INDEX `orders_razorpay_order_id_key`(`razorpay_order_id`),
    INDEX `FKel9kyl84ego2otj2accfd8mr7`(`user_id`),
    UNIQUE INDEX `orders_store_id_order_number_key`(`store_id`, `order_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `product_image_url` VARCHAR(255) NULL,
    `product_name` VARCHAR(255) NOT NULL,
    `product_price` DOUBLE NOT NULL,
    `hsn_code` VARCHAR(12) NULL,
    `gst_rate` DOUBLE NOT NULL DEFAULT 0,
    `taxable_amount` DOUBLE NULL,
    `tax_amount` DOUBLE NOT NULL DEFAULT 0,
    `discount_amount` DOUBLE NOT NULL DEFAULT 0,
    `quantity` INTEGER NOT NULL,
    `subtotal` DOUBLE NOT NULL,
    `cost_price_snapshot` DOUBLE NULL,
    `order_id` BIGINT NOT NULL,
    `product_id` BIGINT NOT NULL,

    INDEX `FKbioxgbv59vetrxe0ejfubep1w`(`order_id`),
    INDEX `FKocimc7dtr037rh4ls4l95nlfi`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `order_item_batch_allocations` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `order_item_id` BIGINT NOT NULL,
    `batch_id` BIGINT NOT NULL,
    `quantity` INTEGER NOT NULL,
    `unit_cost` DOUBLE NOT NULL,

    INDEX `order_item_batch_allocations_order_item_id_idx`(`order_item_id`),
    INDEX `order_item_batch_allocations_batch_id_idx`(`batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `stock_movements` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `product_id` BIGINT NOT NULL,
    `batch_id` BIGINT NULL,
    `movement_type` VARCHAR(30) NOT NULL,
    `qty_delta` INTEGER NOT NULL,
    `balance_after` INTEGER NOT NULL,
    `reference_type` VARCHAR(30) NULL,
    `reference_id` BIGINT NULL,
    `notes` VARCHAR(300) NULL,
    `performed_by` BIGINT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `stock_movements_store_id_idx`(`store_id`),
    INDEX `stock_movements_product_id_created_at_idx`(`product_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contacts` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `created_at` DATETIME(6) NULL DEFAULT CURRENT_TIMESTAMP(6),
    `email` VARCHAR(255) NOT NULL,
    `message` TEXT NOT NULL,
    `name` VARCHAR(255) NOT NULL,
    `subject` VARCHAR(255) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `suppliers` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `name` VARCHAR(150) NOT NULL,
    `contact_person` VARCHAR(100) NULL,
    `phone` VARCHAR(15) NOT NULL,
    `email` VARCHAR(120) NULL,
    `gstin` VARCHAR(15) NULL,
    `state_code` VARCHAR(2) NOT NULL DEFAULT '36',
    `address` VARCHAR(400) NULL,
    `payment_terms_days` INTEGER NOT NULL DEFAULT 30,
    `current_payable` DOUBLE NOT NULL DEFAULT 0,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_orders` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `po_number` VARCHAR(30) NOT NULL,
    `supplier_id` BIGINT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
    `expected_date` DATE NULL,
    `notes` VARCHAR(300) NULL,
    `total_estimated` DOUBLE NOT NULL DEFAULT 0,
    `created_by` BIGINT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `purchase_orders_store_id_idx`(`store_id`),
    INDEX `purchase_orders_supplier_id_idx`(`supplier_id`),
    UNIQUE INDEX `purchase_orders_store_id_po_number_key`(`store_id`, `po_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_order_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `purchase_order_id` BIGINT NOT NULL,
    `product_id` BIGINT NOT NULL,
    `ordered_qty` INTEGER NOT NULL,
    `received_qty` INTEGER NOT NULL DEFAULT 0,
    `expected_rate` DOUBLE NOT NULL,

    INDEX `purchase_order_items_purchase_order_id_idx`(`purchase_order_id`),
    INDEX `purchase_order_items_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_bills` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `bill_number` VARCHAR(30) NOT NULL,
    `supplier_bill_no` VARCHAR(50) NOT NULL,
    `supplier_id` BIGINT NOT NULL,
    `purchase_order_id` BIGINT NULL,
    `bill_date` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `due_date` DATE NULL,
    `subtotal` DOUBLE NOT NULL DEFAULT 0,
    `cgst_amount` DOUBLE NOT NULL DEFAULT 0,
    `sgst_amount` DOUBLE NOT NULL DEFAULT 0,
    `igst_amount` DOUBLE NOT NULL DEFAULT 0,
    `discount_amount` DOUBLE NOT NULL DEFAULT 0,
    `total_amount` DOUBLE NOT NULL,
    `paid_amount` DOUBLE NOT NULL DEFAULT 0,
    `payment_status` VARCHAR(20) NOT NULL DEFAULT 'UNPAID',
    `created_by` BIGINT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `purchase_bills_store_id_idx`(`store_id`),
    INDEX `purchase_bills_supplier_id_idx`(`supplier_id`),
    INDEX `purchase_bills_purchase_order_id_idx`(`purchase_order_id`),
    UNIQUE INDEX `purchase_bills_store_id_bill_number_key`(`store_id`, `bill_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_bill_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `purchase_bill_id` BIGINT NOT NULL,
    `product_id` BIGINT NOT NULL,
    `batch_id` BIGINT NULL,
    `batch_number` VARCHAR(50) NOT NULL,
    `mfg_date` DATE NULL,
    `expiry_date` DATE NULL,
    `qty` INTEGER NOT NULL,
    `free_qty` INTEGER NOT NULL DEFAULT 0,
    `purchase_rate` DOUBLE NOT NULL,
    `mrp` DOUBLE NOT NULL,
    `selling_price` DOUBLE NOT NULL,
    `gst_rate` DOUBLE NOT NULL DEFAULT 0,
    `tax_amount` DOUBLE NOT NULL DEFAULT 0,
    `line_total` DOUBLE NOT NULL,

    INDEX `purchase_bill_items_purchase_bill_id_idx`(`purchase_bill_id`),
    INDEX `purchase_bill_items_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `party_ledgers` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `party_type` VARCHAR(20) NOT NULL,
    `party_id` BIGINT NOT NULL,
    `entry_type` VARCHAR(20) NOT NULL,
    `amount` DOUBLE NOT NULL,
    `balance_after` DOUBLE NOT NULL,
    `payment_mode` VARCHAR(20) NULL,
    `reference_type` VARCHAR(30) NULL,
    `reference_id` BIGINT NULL,
    `notes` VARCHAR(300) NULL,
    `created_by` BIGINT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `party_ledgers_party_type_party_id_created_at_idx`(`party_type`, `party_id`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `store_settings` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `slug` VARCHAR(80) NULL,
    `store_name` VARCHAR(150) NOT NULL DEFAULT 'ShopZone',
    `legal_name` VARCHAR(150) NOT NULL DEFAULT 'ShopZone Retail Pvt Ltd',
    `gstin` VARCHAR(15) NULL,
    `state_code` VARCHAR(2) NOT NULL DEFAULT '36',
    `address` VARCHAR(400) NULL,
    `phone` VARCHAR(20) NULL,
    `email` VARCHAR(120) NULL,
    `invoice_prefix` VARCHAR(16) NOT NULL DEFAULT 'ORD',
    `pos_prefix` VARCHAR(16) NOT NULL DEFAULT 'POS',
    `next_invoice_seq` INTEGER NOT NULL DEFAULT 1,
    `expiry_rescue_rules_json` TEXT NULL,
    `tagline` VARCHAR(200) NULL,
    `footer_note` VARCHAR(300) NULL,
    `upi_id` VARCHAR(80) NULL,
    `subscription_plan` VARCHAR(20) NOT NULL DEFAULT 'PREMIUM',
    `feature_flags_json` TEXT NULL,
    `role_permissions_json` TEXT NULL,
    `plan_prices_json` TEXT NULL,
    `owner_name` VARCHAR(120) NULL,
    `monthly_rent` DOUBLE NOT NULL DEFAULT 0,
    `plan_expires_at` DATETIME(6) NULL,
    `rent_status` VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    `location_name` VARCHAR(150) NULL,
    `location_email` VARCHAR(120) NULL,
    `location_password_hash` VARCHAR(255) NULL,
    `location_address` VARCHAR(400) NULL,

    UNIQUE INDEX `store_settings_slug_key`(`slug`),
    UNIQUE INDEX `store_settings_location_email_key`(`location_email`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `product_images` (
    `product_id` BIGINT NOT NULL,
    `size_bytes` INTEGER NOT NULL,
    `data` MEDIUMBLOB NOT NULL,
    `updated_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    PRIMARY KEY (`product_id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `coupons` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `code` VARCHAR(40) NOT NULL,
    `type` VARCHAR(20) NOT NULL DEFAULT 'PERCENT',
    `value` DOUBLE NOT NULL,
    `min_order_amount` DOUBLE NOT NULL DEFAULT 0,
    `max_discount` DOUBLE NULL,
    `valid_from` DATETIME(6) NULL,
    `valid_to` DATETIME(6) NULL,
    `usage_limit` INTEGER NULL,
    `used_count` INTEGER NOT NULL DEFAULT 0,
    `channel` VARCHAR(20) NOT NULL DEFAULT 'ALL',
    `active` BOOLEAN NOT NULL DEFAULT true,

    UNIQUE INDEX `coupons_store_id_code_key`(`store_id`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `scheme_rules` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `name` VARCHAR(120) NOT NULL,
    `product_id` BIGINT NULL,
    `category` VARCHAR(120) NULL,
    `rule_type` VARCHAR(30) NOT NULL DEFAULT 'QTY_SLAB_DISCOUNT',
    `min_qty` INTEGER NOT NULL DEFAULT 1,
    `free_qty` INTEGER NOT NULL DEFAULT 0,
    `discount_pct` DOUBLE NOT NULL DEFAULT 0,
    `channel` VARCHAR(20) NOT NULL DEFAULT 'ALL',
    `valid_from` DATETIME(6) NULL,
    `valid_to` DATETIME(6) NULL,
    `active` BOOLEAN NOT NULL DEFAULT true,

    INDEX `scheme_rules_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pos_shifts` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `cashier_id` BIGINT NOT NULL,
    `opened_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `closed_at` DATETIME(6) NULL,
    `opening_cash` DOUBLE NOT NULL DEFAULT 0,
    `expected_cash` DOUBLE NULL,
    `actual_cash` DOUBLE NULL,
    `variance` DOUBLE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'OPEN',
    `notes` VARCHAR(300) NULL,

    INDEX `pos_shifts_cashier_id_status_idx`(`cashier_id`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pos_bills` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `bill_number` VARCHAR(30) NOT NULL,
    `shift_id` BIGINT NOT NULL,
    `customer_id` BIGINT NULL,
    `customer_name` VARCHAR(120) NULL,
    `customer_phone` VARCHAR(20) NULL,
    `buyer_gstin` VARCHAR(15) NULL,
    `place_of_supply_state_code` VARCHAR(2) NOT NULL DEFAULT '36',
    `status` VARCHAR(20) NOT NULL DEFAULT 'COMPLETED',
    `subtotal` DOUBLE NOT NULL DEFAULT 0,
    `discount_amount` DOUBLE NOT NULL DEFAULT 0,
    `coupon_code` VARCHAR(40) NULL,
    `cgst_amount` DOUBLE NOT NULL DEFAULT 0,
    `sgst_amount` DOUBLE NOT NULL DEFAULT 0,
    `igst_amount` DOUBLE NOT NULL DEFAULT 0,
    `round_off` DOUBLE NOT NULL DEFAULT 0,
    `total_amount` DOUBLE NOT NULL DEFAULT 0,
    `paid_amount` DOUBLE NOT NULL DEFAULT 0,
    `due_amount` DOUBLE NOT NULL DEFAULT 0,
    `total_cost` DOUBLE NOT NULL DEFAULT 0,
    `verification_hash` VARCHAR(64) NULL,
    `irn` VARCHAR(64) NULL,
    `ack_no` VARCHAR(30) NULL,
    `eway_bill_no` VARCHAR(30) NULL,
    `vehicle_no` VARCHAR(20) NULL,
    `transport_distance_km` INTEGER NULL,
    `notes` VARCHAR(300) NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    UNIQUE INDEX `pos_bills_verification_hash_key`(`verification_hash`),
    INDEX `pos_bills_shift_id_status_idx`(`shift_id`, `status`),
    INDEX `pos_bills_customer_id_idx`(`customer_id`),
    UNIQUE INDEX `pos_bills_store_id_bill_number_key`(`store_id`, `bill_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pos_bill_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `pos_bill_id` BIGINT NOT NULL,
    `product_id` BIGINT NOT NULL,
    `batch_id` BIGINT NULL,
    `product_name` VARCHAR(255) NOT NULL,
    `hsn_code` VARCHAR(12) NULL,
    `qty` INTEGER NOT NULL,
    `mrp` DOUBLE NULL,
    `unit_price` DOUBLE NOT NULL,
    `discount_amount` DOUBLE NOT NULL DEFAULT 0,
    `gst_rate` DOUBLE NOT NULL DEFAULT 0,
    `taxable_amount` DOUBLE NOT NULL DEFAULT 0,
    `tax_amount` DOUBLE NOT NULL DEFAULT 0,
    `line_total` DOUBLE NOT NULL,
    `unit_cost` DOUBLE NOT NULL DEFAULT 0,

    INDEX `pos_bill_items_pos_bill_id_idx`(`pos_bill_id`),
    INDEX `pos_bill_items_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pos_payments` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `pos_bill_id` BIGINT NOT NULL,
    `method` VARCHAR(20) NOT NULL,
    `amount` DOUBLE NOT NULL,
    `reference_no` VARCHAR(80) NULL,
    `paid_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `pos_payments_pos_bill_id_idx`(`pos_bill_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `return_requests` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `return_number` VARCHAR(30) NOT NULL,
    `order_id` BIGINT NULL,
    `pos_bill_id` BIGINT NULL,
    `user_id` BIGINT NOT NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'REQUESTED',
    `reason` VARCHAR(300) NOT NULL,
    `resolution` VARCHAR(30) NOT NULL DEFAULT 'REFUND_KHATA',
    `refund_amount` DOUBLE NOT NULL DEFAULT 0,
    `credit_note_no` VARCHAR(30) NULL,
    `reviewed_by` BIGINT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    `resolved_at` DATETIME(6) NULL,

    INDEX `return_requests_user_id_idx`(`user_id`),
    INDEX `return_requests_order_id_idx`(`order_id`),
    INDEX `return_requests_pos_bill_id_idx`(`pos_bill_id`),
    UNIQUE INDEX `return_requests_store_id_return_number_key`(`store_id`, `return_number`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `return_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `return_request_id` BIGINT NOT NULL,
    `product_id` BIGINT NOT NULL,
    `batch_id` BIGINT NULL,
    `qty` INTEGER NOT NULL,
    `condition` VARCHAR(30) NOT NULL DEFAULT 'SEALED_RESELLABLE',
    `refund_line_amount` DOUBLE NOT NULL DEFAULT 0,

    INDEX `return_items_return_request_id_idx`(`return_request_id`),
    INDEX `return_items_product_id_idx`(`product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `wishlist_items` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `user_id` BIGINT NOT NULL,
    `product_id` BIGINT NOT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `wishlist_items_product_id_idx`(`product_id`),
    UNIQUE INDEX `wishlist_items_user_id_product_id_key`(`user_id`, `product_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `store_id` BIGINT NOT NULL DEFAULT 1,
    `actor_id` BIGINT NULL,
    `actor_role` VARCHAR(30) NULL,
    `action` VARCHAR(60) NOT NULL,
    `entity_type` VARCHAR(40) NOT NULL,
    `entity_id` VARCHAR(60) NULL,
    `before_json` TEXT NULL,
    `after_json` TEXT NULL,
    `created_at` DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),

    INDEX `audit_logs_entity_type_created_at_idx`(`entity_type`, `created_at`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `user` ADD CONSTRAINT `user_custom_role_id_fkey` FOREIGN KEY (`custom_role_id`) REFERENCES `custom_roles`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `products` ADD CONSTRAINT `products_preferred_supplier_id_fkey` FOREIGN KEY (`preferred_supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_batches` ADD CONSTRAINT `product_batches_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cart` ADD CONSTRAINT `FKl70asp4l4w0jmbm1tqyofho4o` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `cart_item` ADD CONSTRAINT `FK1uobyhgl1wvgt1jpccia8xxs3` FOREIGN KEY (`cart_id`) REFERENCES `cart`(`id`) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `cart_item` ADD CONSTRAINT `FKqkqmvkmbtiaqn2nfqf25ymfs2` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `addresses` ADD CONSTRAINT `FKr1tcj8kqft8gecp5kmnarw7cs` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `orders` ADD CONSTRAINT `FKel9kyl84ego2otj2accfd8mr7` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `FKbioxgbv59vetrxe0ejfubep1w` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `order_items` ADD CONSTRAINT `FKocimc7dtr037rh4ls4l95nlfi` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE NO ACTION ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE `order_item_batch_allocations` ADD CONSTRAINT `order_item_batch_allocations_order_item_id_fkey` FOREIGN KEY (`order_item_id`) REFERENCES `order_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `order_item_batch_allocations` ADD CONSTRAINT `order_item_batch_allocations_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `product_batches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `stock_movements` ADD CONSTRAINT `stock_movements_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `product_batches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_purchase_order_id_fkey` FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_orders`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_order_items` ADD CONSTRAINT `purchase_order_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_bills` ADD CONSTRAINT `purchase_bills_supplier_id_fkey` FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_bills` ADD CONSTRAINT `purchase_bills_purchase_order_id_fkey` FOREIGN KEY (`purchase_order_id`) REFERENCES `purchase_orders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_bill_items` ADD CONSTRAINT `purchase_bill_items_purchase_bill_id_fkey` FOREIGN KEY (`purchase_bill_id`) REFERENCES `purchase_bills`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_bill_items` ADD CONSTRAINT `purchase_bill_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_bill_items` ADD CONSTRAINT `purchase_bill_items_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `product_batches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `product_images` ADD CONSTRAINT `product_images_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `scheme_rules` ADD CONSTRAINT `scheme_rules_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_shifts` ADD CONSTRAINT `pos_shifts_cashier_id_fkey` FOREIGN KEY (`cashier_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_bills` ADD CONSTRAINT `pos_bills_shift_id_fkey` FOREIGN KEY (`shift_id`) REFERENCES `pos_shifts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_bills` ADD CONSTRAINT `pos_bills_customer_id_fkey` FOREIGN KEY (`customer_id`) REFERENCES `user`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_bill_items` ADD CONSTRAINT `pos_bill_items_pos_bill_id_fkey` FOREIGN KEY (`pos_bill_id`) REFERENCES `pos_bills`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_bill_items` ADD CONSTRAINT `pos_bill_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_bill_items` ADD CONSTRAINT `pos_bill_items_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `product_batches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_payments` ADD CONSTRAINT `pos_payments_pos_bill_id_fkey` FOREIGN KEY (`pos_bill_id`) REFERENCES `pos_bills`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_requests` ADD CONSTRAINT `return_requests_order_id_fkey` FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_requests` ADD CONSTRAINT `return_requests_pos_bill_id_fkey` FOREIGN KEY (`pos_bill_id`) REFERENCES `pos_bills`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_requests` ADD CONSTRAINT `return_requests_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_items` ADD CONSTRAINT `return_items_return_request_id_fkey` FOREIGN KEY (`return_request_id`) REFERENCES `return_requests`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_items` ADD CONSTRAINT `return_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `return_items` ADD CONSTRAINT `return_items_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `product_batches`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wishlist_items` ADD CONSTRAINT `wishlist_items_user_id_fkey` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `wishlist_items` ADD CONSTRAINT `wishlist_items_product_id_fkey` FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

