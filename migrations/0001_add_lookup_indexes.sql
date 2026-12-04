CREATE INDEX IF NOT EXISTS `idx_logs_org_ts` ON `activity_logs` (`org_id`,`ts`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_email_deliveries_invoice` ON `email_deliveries` (`invoice_id`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_invoice_files_invoice` ON `invoice_files` (`invoice_id`,`created_at`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `idx_payments_invoice` ON `payments` (`invoice_id`,`paid_at`);