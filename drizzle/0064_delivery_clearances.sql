CREATE TABLE `inventory_delivery_clearances` (
	`company_id` text NOT NULL,
	`event_id` text NOT NULL,
	`product_id` text NOT NULL,
	`waste_event_id` text NOT NULL,
	`recorded_by` text NOT NULL,
	`recorded_at` text NOT NULL,
	PRIMARY KEY(`company_id`, `event_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `inventory_delivery_clearances_waste` ON `inventory_delivery_clearances` (`company_id`,`waste_event_id`);--> statement-breakpoint
CREATE TRIGGER inventory_delivery_clearances_kept_update BEFORE UPDATE ON inventory_delivery_clearances
BEGIN SELECT RAISE(ABORT, 'Cleared deliveries are kept as recorded'); END;
--> statement-breakpoint
CREATE TRIGGER inventory_delivery_clearances_kept_delete BEFORE DELETE ON inventory_delivery_clearances
BEGIN SELECT RAISE(ABORT, 'Cleared deliveries are kept as recorded'); END;
