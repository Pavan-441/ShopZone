-- Lets a store hide a product from its online storefront. Every existing product stays visible.
ALTER TABLE `products` ADD COLUMN `show_online` BOOLEAN NOT NULL DEFAULT true;
