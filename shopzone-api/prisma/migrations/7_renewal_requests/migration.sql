-- A renewal request from a store owner can now be accepted or declined, so it carries its store, days and outcome.
ALTER TABLE `contacts` ADD COLUMN `request_store_id` BIGINT NULL,
    ADD COLUMN `request_days` INTEGER NULL,
    ADD COLUMN `request_status` VARCHAR(20) NULL,
    ADD COLUMN `payment_ref` VARCHAR(80) NULL,
    ADD COLUMN `decision_note` VARCHAR(300) NULL,
    ADD COLUMN `decided_at` DATETIME(6) NULL;

-- CreateIndex
CREATE INDEX `contacts_request_store_id_request_status_idx` ON `contacts`(`request_store_id`, `request_status`);

-- Requests sent before this change were plain messages. The newest one of each store becomes a pending request.
UPDATE `contacts` c
JOIN (
  SELECT MAX(m.`id`) AS `id`, s.`id` AS `store_id`
  FROM `contacts` m
  JOIN `store_settings` s
    ON s.`id` > 1 AND m.`subject` LIKE CONCAT('Renewal request: % (store #', s.`id`, ')')
  WHERE m.`store_id` = 1 AND m.`message` REGEXP 'asks to renew for [0-9]{1,3} days'
  GROUP BY s.`id`
) r ON r.`id` = c.`id`
SET c.`request_store_id` = r.`store_id`,
    c.`request_days` = CAST(REGEXP_SUBSTR(REGEXP_SUBSTR(c.`message`, 'asks to renew for [0-9]{1,3} days'), '[0-9]+') AS UNSIGNED),
    c.`request_status` = 'PENDING',
    c.`payment_ref` = NULLIF(
      IF(LOCATE('Payment reference given by the owner: ', c.`message`) > 0,
        LEFT(SUBSTRING_INDEX(SUBSTRING_INDEX(c.`message`, 'Payment reference given by the owner: ', -1), ' (check it before renewing)', 1), 80),
        ''),
      '');
