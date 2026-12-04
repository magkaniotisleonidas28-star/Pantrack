CREATE TABLE `cafe_devices` (
	`id` text PRIMARY KEY NOT NULL,
	`company_id` text NOT NULL,
	`user_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`token_hash` text NOT NULL,
	`epoch` integer NOT NULL,
	`created_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`disconnected_at` integer,
	`disconnected_by` text,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`user_id`) REFERENCES `auth_users`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cafe_device_kind" CHECK("cafe_devices"."kind" IN ('tablet','personal'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cafe_device_token` ON `cafe_devices` (`token_hash`);--> statement-breakpoint
CREATE INDEX `cafe_device_company` ON `cafe_devices` (`company_id`,`disconnected_at`);