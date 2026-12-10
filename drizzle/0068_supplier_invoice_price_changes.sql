CREATE TABLE `supplier_invoice_price_changes` (
	`company_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`product_id` text NOT NULL,
	`operation_id` text NOT NULL,
	`price_before` integer,
	`price_after` integer NOT NULL,
	`changed_by` text NOT NULL,
	`changed_level` text NOT NULL,
	`changed_at` text NOT NULL,
	PRIMARY KEY(`company_id`, `invoice_id`, `product_id`),
	FOREIGN KEY (`company_id`,`invoice_id`) REFERENCES `supplier_invoice_confirmations`(`company_id`,`invoice_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`company_id`,`product_id`) REFERENCES `products`(`owner`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_invoice_price_after" CHECK("supplier_invoice_price_changes"."price_after" BETWEEN 1 AND 10000000),
	CONSTRAINT "supplier_invoice_price_before" CHECK("supplier_invoice_price_changes"."price_before" IS NULL OR "supplier_invoice_price_changes"."price_before" BETWEEN 0 AND 10000000),
	CONSTRAINT "supplier_invoice_price_differs" CHECK("supplier_invoice_price_changes"."price_before" IS NULL OR "supplier_invoice_price_changes"."price_before" <> "supplier_invoice_price_changes"."price_after"),
	CONSTRAINT "supplier_invoice_price_level" CHECK("supplier_invoice_price_changes"."changed_level" IN ('manager','owner'))
);
--> statement-breakpoint
CREATE INDEX `supplier_invoice_price_changes_product` ON `supplier_invoice_price_changes` (`company_id`,`product_id`,`changed_at`);--> statement-breakpoint
ALTER TABLE `supplier_invoice_confirmations` ADD `billed_more` integer;--> statement-breakpoint
CREATE TRIGGER supplier_invoice_confirmations_billed_more BEFORE INSERT ON supplier_invoice_confirmations
WHEN NEW.billed_more IS NULL OR NEW.billed_more NOT BETWEEN 0 AND 60
BEGIN SELECT RAISE(ABORT, 'A confirmation records its delivery check'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_price_changes_added BEFORE INSERT ON supplier_invoice_price_changes
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_confirmations c JOIN supplier_invoices i ON i.company_id=c.company_id AND i.id=c.invoice_id
   WHERE c.company_id=NEW.company_id AND c.invoice_id=NEW.invoice_id AND c.operation_id=NEW.operation_id AND i.status='unconfirmed')
 OR NOT EXISTS (SELECT 1 FROM products p WHERE p.owner=NEW.company_id AND p.id=NEW.product_id AND json_extract(p.data,'$.removedAt') IS NULL
   AND ((NEW.price_before IS NULL AND (json_extract(p.data,'$.priceKnown') IS 0 OR coalesce(json_extract(p.data,'$.price'),0)<=0))
     OR (NEW.price_before IS NOT NULL AND json_extract(p.data,'$.priceKnown') IS NOT 0 AND json_extract(p.data,'$.price')=NEW.price_before)))
BEGIN SELECT RAISE(ABORT, 'A price changes only while confirming, from the price shown'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_price_changes_kept_update BEFORE UPDATE ON supplier_invoice_price_changes
BEGIN SELECT RAISE(ABORT, 'Price changes are kept as made'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_price_changes_kept_delete BEFORE DELETE ON supplier_invoice_price_changes
BEGIN SELECT RAISE(ABORT, 'Price changes are kept as made'); END;
