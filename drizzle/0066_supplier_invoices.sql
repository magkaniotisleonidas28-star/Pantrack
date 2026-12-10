CREATE TABLE `supplier_invoice_files` (
	`company_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`page` integer NOT NULL,
	`sha256` text NOT NULL,
	`media_type` text NOT NULL,
	`byte_size` integer NOT NULL,
	`object_key` text NOT NULL,
	PRIMARY KEY(`company_id`, `invoice_id`, `page`),
	FOREIGN KEY (`company_id`,`invoice_id`) REFERENCES `supplier_invoices`(`company_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_invoice_file_type" CHECK("supplier_invoice_files"."media_type" IN ('image/jpeg','application/pdf')),
	CONSTRAINT "supplier_invoice_file_page" CHECK("supplier_invoice_files"."page" BETWEEN 1 AND 8),
	CONSTRAINT "supplier_invoice_file_size" CHECK("supplier_invoice_files"."byte_size" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `supplier_invoice_file_key` ON `supplier_invoice_files` (`object_key`);--> statement-breakpoint
CREATE TABLE `supplier_invoices` (
	`company_id` text NOT NULL,
	`id` text NOT NULL,
	`supplier_name` text NOT NULL,
	`delivered_on` text NOT NULL,
	`keep_until` text NOT NULL,
	`file_kind` text NOT NULL,
	`page_count` integer NOT NULL,
	`fingerprint` text NOT NULL,
	`status` text DEFAULT 'unconfirmed' NOT NULL,
	`added_by` text NOT NULL,
	`added_level` text NOT NULL,
	`device_id` text,
	`added_at` text NOT NULL,
	`removed_by` text,
	`removed_at` text,
	`files_removed_at` text,
	PRIMARY KEY(`company_id`, `id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_invoice_kind" CHECK("supplier_invoices"."file_kind" IN ('photos','pdf')),
	CONSTRAINT "supplier_invoice_pages" CHECK("supplier_invoices"."page_count" BETWEEN 1 AND 8),
	CONSTRAINT "supplier_invoice_status" CHECK("supplier_invoices"."status" IN ('unconfirmed','confirmed','removed')),
	CONSTRAINT "supplier_invoice_level" CHECK("supplier_invoices"."added_level" IN ('staff','manager','owner'))
);
--> statement-breakpoint
CREATE INDEX `supplier_invoices_recent` ON `supplier_invoices` (`company_id`,`status`,`delivered_on`,`added_at`);--> statement-breakpoint
CREATE TRIGGER supplier_invoices_added BEFORE INSERT ON supplier_invoices
WHEN NEW.status!='unconfirmed' OR NEW.removed_by IS NOT NULL OR NEW.removed_at IS NOT NULL OR NEW.files_removed_at IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'A new invoice starts unconfirmed'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoices_kept BEFORE UPDATE ON supplier_invoices
WHEN NEW.company_id IS NOT OLD.company_id OR NEW.id IS NOT OLD.id OR NEW.supplier_name IS NOT OLD.supplier_name
 OR NEW.delivered_on IS NOT OLD.delivered_on OR NEW.keep_until IS NOT OLD.keep_until OR NEW.file_kind IS NOT OLD.file_kind
 OR NEW.page_count IS NOT OLD.page_count OR NEW.fingerprint IS NOT OLD.fingerprint OR NEW.added_by IS NOT OLD.added_by
 OR NEW.added_level IS NOT OLD.added_level OR NEW.device_id IS NOT OLD.device_id OR NEW.added_at IS NOT OLD.added_at
 OR NOT ((OLD.status='unconfirmed' AND NEW.status='removed' AND NEW.removed_by IS NOT NULL AND NEW.removed_at IS NOT NULL AND NEW.files_removed_at IS NULL)
  OR (OLD.status='removed' AND NEW.status='removed' AND NEW.removed_by IS OLD.removed_by AND NEW.removed_at IS OLD.removed_at
   AND OLD.files_removed_at IS NULL AND NEW.files_removed_at IS NOT NULL))
BEGIN SELECT RAISE(ABORT, 'Invoices are kept as added'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoices_kept_delete BEFORE DELETE ON supplier_invoices
BEGIN SELECT RAISE(ABORT, 'Invoices are kept as added'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_files_added BEFORE INSERT ON supplier_invoice_files
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoices i WHERE i.company_id=NEW.company_id AND i.id=NEW.invoice_id
 AND i.status='unconfirmed' AND NEW.page<=i.page_count AND (i.file_kind='pdf')=(NEW.media_type='application/pdf'))
BEGIN SELECT RAISE(ABORT, 'Invoice pages belong to an unconfirmed invoice'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_files_kept_update BEFORE UPDATE ON supplier_invoice_files
BEGIN SELECT RAISE(ABORT, 'Invoice pages are kept as added'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_files_kept_delete BEFORE DELETE ON supplier_invoice_files
BEGIN SELECT RAISE(ABORT, 'Invoice pages are kept as added'); END;
