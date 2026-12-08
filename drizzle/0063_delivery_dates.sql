CREATE TABLE `inventory_delivery_dates` (
	`company_id` text NOT NULL,
	`event_id` text NOT NULL,
	`product_id` text NOT NULL,
	`use_by` text NOT NULL,
	`source` text NOT NULL,
	`keeps_for_days` integer NOT NULL,
	`recorded_by` text NOT NULL,
	`recorded_at` text NOT NULL,
	PRIMARY KEY(`company_id`, `event_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "inventory_delivery_date_source" CHECK("inventory_delivery_dates"."source" IN ('calculated','printed')),
	CONSTRAINT "inventory_delivery_date_day" CHECK("inventory_delivery_dates"."use_by" GLOB '[0-9][0-9][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),
	CONSTRAINT "inventory_delivery_date_keeps" CHECK("inventory_delivery_dates"."keeps_for_days" BETWEEN 1 AND 730)
);
--> statement-breakpoint
CREATE INDEX `inventory_delivery_dates_product` ON `inventory_delivery_dates` (`company_id`,`product_id`,`use_by`);--> statement-breakpoint
CREATE TRIGGER inventory_delivery_dates_kept_update BEFORE UPDATE ON inventory_delivery_dates
BEGIN SELECT RAISE(ABORT, 'Delivery dates are kept as recorded'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_delivery_dates_kept_delete BEFORE DELETE ON inventory_delivery_dates
BEGIN SELECT RAISE(ABORT, 'Delivery dates are kept as recorded'); END;
