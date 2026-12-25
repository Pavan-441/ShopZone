-- CreateTable
CREATE TABLE `auth_lockouts` (
    `key` VARCHAR(191) NOT NULL,
    `failures` INTEGER NOT NULL DEFAULT 0,
    `locked_until` DATETIME(6) NULL,
    `updated_at` DATETIME(6) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `password_reset_codes` (
    `key` VARCHAR(191) NOT NULL,
    `code_hash` CHAR(64) NOT NULL,
    `expires_at` DATETIME(6) NOT NULL,
    `attempts` INTEGER NOT NULL DEFAULT 0,
    `issued_count` INTEGER NOT NULL DEFAULT 1,
    `window_start` DATETIME(6) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

