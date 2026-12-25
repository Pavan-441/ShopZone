
ALTER TABLE `party_ledgers` ADD COLUMN `shift_id` BIGINT NULL;

-- AlterTable
ALTER TABLE `pos_bill_items` ADD COLUMN `manual_discount` DECIMAL(14, 2) NULL;

-- AlterTable
ALTER TABLE `pos_payments` ADD COLUMN `shift_id` BIGINT NULL,
    ADD COLUMN `tendered_amount` DECIMAL(14, 2) NULL;

-- AlterTable
ALTER TABLE `return_requests` ADD COLUMN `refund_status` VARCHAR(20) NOT NULL DEFAULT 'NONE',
    MODIFY `resolution` VARCHAR(30) NOT NULL DEFAULT 'REFUND_ORIGINAL';

-- AlterTable
ALTER TABLE `user` ADD COLUMN `token_version` INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `pos_bill_item_allocations` (
    `id` BIGINT NOT NULL AUTO_INCREMENT,
    `pos_bill_item_id` BIGINT NOT NULL,
    `batch_id` BIGINT NOT NULL,
    `quantity` INTEGER NOT NULL,
    `unit_cost` DECIMAL(14, 4) NOT NULL,

    INDEX `pos_bill_item_allocations_pos_bill_item_id_idx`(`pos_bill_item_id`),
    INDEX `pos_bill_item_allocations_batch_id_idx`(`batch_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `party_ledgers_shift_id_idx` ON `party_ledgers`(`shift_id`);

-- CreateIndex
CREATE INDEX `pos_payments_shift_id_idx` ON `pos_payments`(`shift_id`);

-- AddForeignKey
ALTER TABLE `pos_bill_item_allocations` ADD CONSTRAINT `pos_bill_item_allocations_pos_bill_item_id_fkey` FOREIGN KEY (`pos_bill_item_id`) REFERENCES `pos_bill_items`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pos_bill_item_allocations` ADD CONSTRAINT `pos_bill_item_allocations_batch_id_fkey` FOREIGN KEY (`batch_id`) REFERENCES `product_batches`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;


-- Every store needs its own slug, because a store's web address now matches this column only (never its name, which an
-- owner can change to another store's address).
UPDATE `store_settings` s
JOIN (
  SELECT `id`, `base`, ROW_NUMBER() OVER (PARTITION BY `base` ORDER BY `id`) AS `nth`
  FROM (
    SELECT `id`, TRIM(BOTH '-' FROM REGEXP_REPLACE(LOWER(`store_name`), '[^a-z0-9]+', '-')) AS `base`
    FROM `store_settings`
    WHERE `slug` IS NULL
  ) named
) d ON d.`id` = s.`id`
LEFT JOIN (SELECT `slug` FROM `store_settings` WHERE `slug` IS NOT NULL) taken ON taken.`slug` = d.`base`
SET s.`slug` = CASE
  WHEN d.`base` = '' THEN CONCAT('store-', s.`id`)
  WHEN d.`nth` > 1 OR taken.`slug` IS NOT NULL THEN CONCAT(LEFT(d.`base`, 60), '-', s.`id`)
  ELSE LEFT(d.`base`, 80)
END;

-- Returns: the online refund is now called REFUND_ORIGINAL, and each return says whether its money is still owed.
UPDATE `return_requests` SET `resolution` = 'REFUND_ORIGINAL' WHERE `resolution` = 'REFUND_RAZORPAY';
UPDATE `return_requests` SET `refund_status` = 'DONE'
  WHERE `status` = 'COMPLETED' OR (`status` = 'APPROVED' AND `resolution` = 'REFUND_KHATA');
UPDATE `return_requests` SET `refund_status` = 'PENDING'
  WHERE `status` = 'APPROVED' AND `resolution` = 'REFUND_ORIGINAL' AND `refund_amount` > 0;

-- Every e-invoice and e-way bill number stored so far was made up by the app (no government service was ever called),
-- so none of them is real. Staff now enter the numbers issued by the portal.
UPDATE `orders` SET `irn` = NULL, `ack_no` = NULL, `eway_bill_no` = NULL WHERE `irn` IS NOT NULL OR `eway_bill_no` IS NOT NULL;
UPDATE `pos_bills` SET `irn` = NULL, `ack_no` = NULL, `eway_bill_no` = NULL WHERE `irn` IS NOT NULL OR `eway_bill_no` IS NOT NULL;
