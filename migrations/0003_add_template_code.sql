ALTER TABLE `templates` ADD `code` text;--> statement-breakpoint
CREATE UNIQUE INDEX `templates_org_code_unique` ON `templates` (`org_id`,`code`);