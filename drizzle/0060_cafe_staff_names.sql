CREATE TABLE `cafe_entry_names` (
	`company_id` text NOT NULL,
	`operation_id` text NOT NULL,
	`kind` text NOT NULL,
	`staff_name_id` text,
	`staff_name` text,
	`skipped` integer DEFAULT 0 NOT NULL,
	`device_id` text,
	`level` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`company_id`, `operation_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cafe_entry_name_kind" CHECK("cafe_entry_names"."kind" IN ('waste','run_out','delivery_count','count')),
	CONSTRAINT "cafe_entry_name_level" CHECK("cafe_entry_names"."level" IN ('staff','manager','owner'))
);
--> statement-breakpoint
CREATE INDEX `cafe_entry_name_recent` ON `cafe_entry_names` (`company_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `cafe_staff_names` (
	`company_id` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`created_at` integer NOT NULL,
	`created_by` text NOT NULL,
	`removed_at` integer,
	`removed_by` text,
	PRIMARY KEY(`company_id`, `id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cafe_staff_name_listed` ON `cafe_staff_names` (`company_id`,`name_key`) WHERE removed_at IS NULL;--> statement-breakpoint
CREATE TABLE `cafe_staff_settings` (
	`company_id` text PRIMARY KEY NOT NULL,
	`names_enabled` integer DEFAULT 1 NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
