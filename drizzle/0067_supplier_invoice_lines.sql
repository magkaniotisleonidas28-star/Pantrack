CREATE TABLE `supplier_invoice_confirmations` (
	`company_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`line_version` integer NOT NULL,
	`operation_id` text NOT NULL,
	`adds_up` integer NOT NULL,
	`confirmed_by` text NOT NULL,
	`confirmed_level` text NOT NULL,
	`confirmed_at` text NOT NULL,
	PRIMARY KEY(`company_id`, `invoice_id`),
	FOREIGN KEY (`company_id`,`invoice_id`,`line_version`) REFERENCES `supplier_invoice_line_versions`(`company_id`,`invoice_id`,`version`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_invoice_confirm_adds_up" CHECK("supplier_invoice_confirmations"."adds_up" IN (0,1)),
	CONSTRAINT "supplier_invoice_confirm_level" CHECK("supplier_invoice_confirmations"."confirmed_level" IN ('manager','owner'))
);
--> statement-breakpoint
CREATE TABLE `supplier_invoice_line_versions` (
	`company_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`version` integer NOT NULL,
	`operation_id` text NOT NULL,
	`data_json` text NOT NULL,
	`source` text NOT NULL,
	`reading_id` text,
	`saved_by` text NOT NULL,
	`saved_level` text NOT NULL,
	`saved_at` text NOT NULL,
	PRIMARY KEY(`company_id`, `invoice_id`, `version`),
	FOREIGN KEY (`company_id`,`invoice_id`) REFERENCES `supplier_invoices`(`company_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_invoice_line_json" CHECK(json_valid("supplier_invoice_line_versions"."data_json")),
	CONSTRAINT "supplier_invoice_line_source" CHECK("supplier_invoice_line_versions"."source" IN ('typed','reader')),
	CONSTRAINT "supplier_invoice_line_version" CHECK("supplier_invoice_line_versions"."version" >= 1),
	CONSTRAINT "supplier_invoice_line_level" CHECK("supplier_invoice_line_versions"."saved_level" IN ('manager','owner'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_invoice_line_operation` ON `supplier_invoice_line_versions` (`company_id`,`operation_id`);--> statement-breakpoint
CREATE TABLE `supplier_invoice_readings` (
	`company_id` text NOT NULL,
	`id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`reader` text NOT NULL,
	`requested_by` text NOT NULL,
	`requested_at` text NOT NULL,
	`outcome` text NOT NULL,
	`result_json` text,
	PRIMARY KEY(`company_id`, `id`),
	FOREIGN KEY (`company_id`,`invoice_id`) REFERENCES `supplier_invoices`(`company_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_invoice_reading_outcome" CHECK("supplier_invoice_readings"."outcome" IN ('read','failed')),
	CONSTRAINT "supplier_invoice_reading_result" CHECK(("supplier_invoice_readings"."outcome"='read' AND "supplier_invoice_readings"."result_json" IS NOT NULL AND json_valid("supplier_invoice_readings"."result_json")) OR ("supplier_invoice_readings"."outcome"='failed' AND "supplier_invoice_readings"."result_json" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `supplier_invoice_readings_invoice` ON `supplier_invoice_readings` (`company_id`,`invoice_id`,`requested_at`);--> statement-breakpoint
DROP TRIGGER supplier_invoices_kept;
--> statement-breakpoint
CREATE TRIGGER supplier_invoices_kept BEFORE UPDATE ON supplier_invoices
WHEN NEW.company_id IS NOT OLD.company_id OR NEW.id IS NOT OLD.id OR NEW.supplier_name IS NOT OLD.supplier_name
 OR NEW.delivered_on IS NOT OLD.delivered_on OR NEW.keep_until IS NOT OLD.keep_until OR NEW.file_kind IS NOT OLD.file_kind
 OR NEW.page_count IS NOT OLD.page_count OR NEW.fingerprint IS NOT OLD.fingerprint OR NEW.added_by IS NOT OLD.added_by
 OR NEW.added_level IS NOT OLD.added_level OR NEW.device_id IS NOT OLD.device_id OR NEW.added_at IS NOT OLD.added_at
 OR NOT ((OLD.status='unconfirmed' AND NEW.status='removed' AND NEW.removed_by IS NOT NULL AND NEW.removed_at IS NOT NULL AND NEW.files_removed_at IS NULL)
  OR (OLD.status='removed' AND NEW.status='removed' AND NEW.removed_by IS OLD.removed_by AND NEW.removed_at IS OLD.removed_at
   AND OLD.files_removed_at IS NULL AND NEW.files_removed_at IS NOT NULL)
  OR (OLD.status='unconfirmed' AND NEW.status='confirmed' AND NEW.removed_by IS NULL AND NEW.removed_at IS NULL AND NEW.files_removed_at IS NULL
   AND EXISTS (SELECT 1 FROM supplier_invoice_confirmations c WHERE c.company_id=NEW.company_id AND c.invoice_id=NEW.id)))
BEGIN SELECT RAISE(ABORT, 'Invoices are kept as added'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_lines_added BEFORE INSERT ON supplier_invoice_line_versions
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoices i WHERE i.company_id=NEW.company_id AND i.id=NEW.invoice_id AND i.status='unconfirmed')
 OR NEW.version IS NOT (SELECT COALESCE(MAX(v.version),0)+1 FROM supplier_invoice_line_versions v WHERE v.company_id=NEW.company_id AND v.invoice_id=NEW.invoice_id)
 OR (NEW.source='reader') IS NOT (NEW.reading_id IS NOT NULL)
 OR (NEW.reading_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM supplier_invoice_readings r
  WHERE r.company_id=NEW.company_id AND r.id=NEW.reading_id AND r.invoice_id=NEW.invoice_id AND r.outcome='read'))
BEGIN SELECT RAISE(ABORT, 'Invoice lines are saved on an unconfirmed invoice, one version after another'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_lines_kept_update BEFORE UPDATE ON supplier_invoice_line_versions
BEGIN SELECT RAISE(ABORT, 'Saved invoice lines are kept as saved'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_lines_kept_delete BEFORE DELETE ON supplier_invoice_line_versions
BEGIN SELECT RAISE(ABORT, 'Saved invoice lines are kept as saved'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_readings_added BEFORE INSERT ON supplier_invoice_readings
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoices i WHERE i.company_id=NEW.company_id AND i.id=NEW.invoice_id AND i.status='unconfirmed')
BEGIN SELECT RAISE(ABORT, 'Invoices are read before they are confirmed'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_readings_kept_update BEFORE UPDATE ON supplier_invoice_readings
BEGIN SELECT RAISE(ABORT, 'Invoice readings are kept as read'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_readings_kept_delete BEFORE DELETE ON supplier_invoice_readings
BEGIN SELECT RAISE(ABORT, 'Invoice readings are kept as read'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_confirmations_added BEFORE INSERT ON supplier_invoice_confirmations
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoices i WHERE i.company_id=NEW.company_id AND i.id=NEW.invoice_id AND i.status='unconfirmed')
 OR NEW.line_version IS NOT (SELECT MAX(v.version) FROM supplier_invoice_line_versions v WHERE v.company_id=NEW.company_id AND v.invoice_id=NEW.invoice_id)
BEGIN SELECT RAISE(ABORT, 'An unconfirmed invoice is confirmed with its latest lines'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_confirmations_kept_update BEFORE UPDATE ON supplier_invoice_confirmations
BEGIN SELECT RAISE(ABORT, 'Confirmations are kept as made'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_confirmations_kept_delete BEFORE DELETE ON supplier_invoice_confirmations
BEGIN SELECT RAISE(ABORT, 'Confirmations are kept as made'); END;
