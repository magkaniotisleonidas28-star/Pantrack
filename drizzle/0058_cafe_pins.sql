CREATE TABLE `cafe_pin_attempts` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`company_id` text NOT NULL,
	`device_id` text NOT NULL,
	`at` integer NOT NULL,
	`outcome` text NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`device_id`) REFERENCES `cafe_devices`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cafe_pin_attempt_outcome" CHECK("cafe_pin_attempts"."outcome" IN ('pending','wrong','right'))
);
--> statement-breakpoint
CREATE INDEX `cafe_pin_attempt_device` ON `cafe_pin_attempts` (`device_id`,`seq`);--> statement-breakpoint
CREATE INDEX `cafe_pin_attempt_company` ON `cafe_pin_attempts` (`company_id`,`at`);--> statement-breakpoint
CREATE TABLE `cafe_pins` (
	`company_id` text NOT NULL,
	`level` text NOT NULL,
	`hash` text NOT NULL,
	`salt` text NOT NULL,
	`key_version` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`updated_by` text NOT NULL,
	PRIMARY KEY(`company_id`, `level`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cafe_pin_level" CHECK("cafe_pins"."level" IN ('manager','owner'))
);
--> statement-breakpoint
ALTER TABLE `cafe_devices` ADD `level` text DEFAULT 'staff' NOT NULL;--> statement-breakpoint
ALTER TABLE `cafe_devices` ADD `level_active_at` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cafe_devices` ADD `pin_paused_until` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cafe_devices` ADD `pin_pauses` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `cafe_devices` ADD `pin_streak_after` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE TRIGGER cafe_device_level_insert BEFORE INSERT ON cafe_devices
WHEN NEW.level NOT IN ('staff','manager','owner')
BEGIN SELECT RAISE(ABORT,'Invalid device level'); END;
--> statement-breakpoint
CREATE TRIGGER cafe_device_level_update BEFORE UPDATE OF level ON cafe_devices
WHEN NEW.level NOT IN ('staff','manager','owner')
BEGIN SELECT RAISE(ABORT,'Invalid device level'); END;
