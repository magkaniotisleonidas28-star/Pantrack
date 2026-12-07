CREATE TABLE `inventory_count_reviews` (
	`company_id` text NOT NULL,
	`count_id` text NOT NULL,
	`product_id` text NOT NULL,
	`flagged` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`undo_count_id` text,
	`created_at` text NOT NULL,
	`reviewed_at` text,
	`reviewed_by` text,
	PRIMARY KEY(`company_id`, `count_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company_id`,`count_id`) REFERENCES `inventory_reconciliations`(`company_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "inventory_count_review_status" CHECK("inventory_count_reviews"."status" IN ('open','kept','undone')),
	CONSTRAINT "inventory_count_review_undo" CHECK(("inventory_count_reviews"."status"='undone')=("inventory_count_reviews"."undo_count_id" IS NOT NULL)),
	CONSTRAINT "inventory_count_review_reviewed" CHECK(("inventory_count_reviews"."status"='open')=("inventory_count_reviews"."reviewed_at" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `inventory_count_review_status` ON `inventory_count_reviews` (`company_id`,`status`);--> statement-breakpoint
CREATE TRIGGER inventory_count_review_forward BEFORE UPDATE ON inventory_count_reviews
WHEN OLD.status='undone' OR NEW.status='open' OR NEW.company_id IS NOT OLD.company_id OR NEW.count_id IS NOT OLD.count_id OR NEW.product_id IS NOT OLD.product_id OR NEW.flagged IS NOT OLD.flagged OR NEW.created_at IS NOT OLD.created_at
BEGIN SELECT RAISE(ABORT, 'Count reviews only move forward'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_count_review_kept BEFORE DELETE ON inventory_count_reviews
BEGIN SELECT RAISE(ABORT, 'Count reviews are kept'); END;
