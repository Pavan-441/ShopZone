-- AlterTable
ALTER TABLE `store_settings` ADD COLUMN `smtp_host` VARCHAR(120) NULL,
    ADD COLUMN `smtp_password_enc` VARCHAR(512) NULL,
    ADD COLUMN `smtp_port` INTEGER NULL;

