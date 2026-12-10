CREATE TABLE `supplier_invoice_removals` (
	`company_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`delivered_on` text NOT NULL,
	`keep_until` text NOT NULL,
	`removed_at` text NOT NULL,
	PRIMARY KEY(`company_id`, `invoice_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `supplier_invoices_keep_until` ON `supplier_invoices` (`keep_until`);--> statement-breakpoint
CREATE INDEX `supplier_invoices_files_left` ON `supplier_invoices` (`status`,`files_removed_at`);
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_removals_added BEFORE INSERT ON supplier_invoice_removals
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoices i WHERE i.company_id=NEW.company_id AND i.id=NEW.invoice_id
   AND i.delivered_on=NEW.delivered_on AND i.keep_until=NEW.keep_until AND i.keep_until<date('now','-1 day'))
BEGIN SELECT RAISE(ABORT, 'An invoice is removed only after its kept-until date'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_removals_kept_update BEFORE UPDATE ON supplier_invoice_removals
BEGIN SELECT RAISE(ABORT, 'Removals are kept as recorded'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_removals_kept_delete BEFORE DELETE ON supplier_invoice_removals
BEGIN SELECT RAISE(ABORT, 'Removals are kept as recorded'); END;
--> statement-breakpoint
DROP TRIGGER supplier_invoice_price_changes_kept_delete;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_price_changes_kept_delete BEFORE DELETE ON supplier_invoice_price_changes
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_removals r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.invoice_id)
BEGIN SELECT RAISE(ABORT, 'Price changes are kept as made'); END;
--> statement-breakpoint
DROP TRIGGER supplier_invoice_confirmations_kept_delete;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_confirmations_kept_delete BEFORE DELETE ON supplier_invoice_confirmations
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_removals r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.invoice_id)
BEGIN SELECT RAISE(ABORT, 'Confirmations are kept as made'); END;
--> statement-breakpoint
DROP TRIGGER supplier_invoice_lines_kept_delete;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_lines_kept_delete BEFORE DELETE ON supplier_invoice_line_versions
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_removals r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.invoice_id)
BEGIN SELECT RAISE(ABORT, 'Saved invoice lines are kept as saved'); END;
--> statement-breakpoint
DROP TRIGGER supplier_invoice_readings_kept_delete;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_readings_kept_delete BEFORE DELETE ON supplier_invoice_readings
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_removals r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.invoice_id)
BEGIN SELECT RAISE(ABORT, 'Invoice readings are kept as read'); END;
--> statement-breakpoint
DROP TRIGGER supplier_invoice_reading_claims_kept_delete;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_reading_claims_kept_delete BEFORE DELETE ON supplier_invoice_reading_claims
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_removals r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.invoice_id)
BEGIN SELECT RAISE(ABORT, 'A reading claim is settled once'); END;
--> statement-breakpoint
DROP TRIGGER supplier_invoice_files_kept_delete;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_files_kept_delete BEFORE DELETE ON supplier_invoice_files
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_removals r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.invoice_id)
BEGIN SELECT RAISE(ABORT, 'Invoice pages are kept as added'); END;
--> statement-breakpoint
DROP TRIGGER supplier_invoices_kept_delete;
--> statement-breakpoint
CREATE TRIGGER supplier_invoices_kept_delete BEFORE DELETE ON supplier_invoices
WHEN OLD.keep_until>=date('now','-1 day')
 OR NOT EXISTS (SELECT 1 FROM supplier_invoice_removals r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.id)
 OR EXISTS (SELECT 1 FROM supplier_invoice_files f WHERE f.company_id=OLD.company_id AND f.invoice_id=OLD.id)
 OR EXISTS (SELECT 1 FROM supplier_invoice_line_versions v WHERE v.company_id=OLD.company_id AND v.invoice_id=OLD.id)
 OR EXISTS (SELECT 1 FROM supplier_invoice_readings r WHERE r.company_id=OLD.company_id AND r.invoice_id=OLD.id)
 OR EXISTS (SELECT 1 FROM supplier_invoice_reading_claims c WHERE c.company_id=OLD.company_id AND c.invoice_id=OLD.id)
 OR EXISTS (SELECT 1 FROM supplier_invoice_confirmations c WHERE c.company_id=OLD.company_id AND c.invoice_id=OLD.id)
 OR EXISTS (SELECT 1 FROM supplier_invoice_price_changes p WHERE p.company_id=OLD.company_id AND p.invoice_id=OLD.id)
BEGIN SELECT RAISE(ABORT, 'Invoices are kept as added'); END;
