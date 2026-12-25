-- CreateTable
CREATE TABLE `document_counters` (
    `store_id` BIGINT NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `last_number` INTEGER NOT NULL,

    PRIMARY KEY (`store_id`, `kind`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE UNIQUE INDEX `return_requests_store_id_credit_note_no_key` ON `return_requests`(`store_id`, `credit_note_no`);

