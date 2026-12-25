-- Lets a store switch a product off without deleting it. Every existing product stays switched on.
ALTER TABLE `products` ADD COLUMN `enabled` BOOLEAN NOT NULL DEFAULT true;
