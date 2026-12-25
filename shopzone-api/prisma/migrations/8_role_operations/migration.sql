-- A custom role can be switched off without deleting it. Every existing role stays on.
ALTER TABLE `custom_roles` ADD COLUMN `active` BOOLEAN NOT NULL DEFAULT true;
