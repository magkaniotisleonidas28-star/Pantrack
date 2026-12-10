CREATE TABLE `supplier_invoice_reading_claims` (
	`company_id` text NOT NULL,
	`reading_id` text NOT NULL,
	`invoice_id` text NOT NULL,
	`reader` text NOT NULL,
	`claimed_by` text NOT NULL,
	`claimed_at` text NOT NULL,
	`status` text NOT NULL,
	`provider` text,
	`model` text,
	`input_tokens` integer,
	`output_tokens` integer,
	`cost_micro_usd` integer NOT NULL,
	`settled_at` text,
	PRIMARY KEY(`company_id`, `reading_id`),
	FOREIGN KEY (`company_id`,`invoice_id`) REFERENCES `supplier_invoices`(`company_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "supplier_invoice_claim_status" CHECK("supplier_invoice_reading_claims"."status" IN ('pending','read','failed')),
	CONSTRAINT "supplier_invoice_claim_cost" CHECK("supplier_invoice_reading_claims"."cost_micro_usd" >= 0),
	CONSTRAINT "supplier_invoice_claim_settled" CHECK(("supplier_invoice_reading_claims"."status" = 'pending') = ("supplier_invoice_reading_claims"."settled_at" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `supplier_invoice_reading_claims_month` ON `supplier_invoice_reading_claims` (`company_id`,`claimed_at`);
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_reading_claims_added BEFORE INSERT ON supplier_invoice_reading_claims
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoices i WHERE i.company_id=NEW.company_id AND i.id=NEW.invoice_id AND i.status='unconfirmed')
 OR NEW.status<>'pending'
 OR (SELECT COALESCE(SUM(c.cost_micro_usd),0) FROM supplier_invoice_reading_claims c
     WHERE c.company_id=NEW.company_id AND substr(c.claimed_at,1,7)=substr(NEW.claimed_at,1,7))+NEW.cost_micro_usd>10000000
BEGIN SELECT RAISE(ABORT, 'A reading is claimed only for an open invoice while the month has room'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_reading_claims_kept_update BEFORE UPDATE ON supplier_invoice_reading_claims
WHEN OLD.status<>'pending' OR NEW.status='pending'
 OR NEW.company_id IS NOT OLD.company_id OR NEW.reading_id IS NOT OLD.reading_id OR NEW.invoice_id IS NOT OLD.invoice_id
 OR NEW.reader IS NOT OLD.reader OR NEW.claimed_by IS NOT OLD.claimed_by OR NEW.claimed_at IS NOT OLD.claimed_at
BEGIN SELECT RAISE(ABORT, 'A reading claim is settled once'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_reading_claims_kept_delete BEFORE DELETE ON supplier_invoice_reading_claims
BEGIN SELECT RAISE(ABORT, 'A reading claim is settled once'); END;
--> statement-breakpoint
CREATE TRIGGER supplier_invoice_readings_claimed BEFORE INSERT ON supplier_invoice_readings
WHEN NOT EXISTS (SELECT 1 FROM supplier_invoice_reading_claims c
   WHERE c.company_id=NEW.company_id AND c.reading_id=NEW.id AND c.invoice_id=NEW.invoice_id AND c.status=NEW.outcome)
BEGIN SELECT RAISE(ABORT, 'A reading is counted against the month''s cap'); END;
