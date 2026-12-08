CREATE TABLE `clover_item_prices` (
	`company_id` text NOT NULL,
	`environment` text NOT NULL,
	`merchant_id` text NOT NULL,
	`item_id` text NOT NULL,
	`price_cents` integer,
	`price_type` text NOT NULL,
	`seen_at` text NOT NULL,
	PRIMARY KEY(`company_id`, `environment`, `merchant_id`, `item_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "clover_item_price_amount" CHECK("clover_item_prices"."price_cents" IS NULL OR ("clover_item_prices"."price_cents">=0 AND "clover_item_prices"."price_cents"<=100000000))
);
--> statement-breakpoint
CREATE TABLE `menu_item_prices` (
	`company_id` text NOT NULL,
	`recipe_id` text NOT NULL,
	`price_cents` integer NOT NULL,
	`updated_at` text NOT NULL,
	`updated_by` text NOT NULL,
	PRIMARY KEY(`company_id`, `recipe_id`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "menu_item_price_amount" CHECK("menu_item_prices"."price_cents">0 AND "menu_item_prices"."price_cents"<=100000000)
);
