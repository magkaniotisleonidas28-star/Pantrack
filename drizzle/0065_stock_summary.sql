-- Keep settings and receipts from local previews that applied 0064_stock_summary.sql.
CREATE TABLE IF NOT EXISTS `stock_summary_receipts` (
	`company_id` text NOT NULL,
	`local_date` text NOT NULL,
	`id` text NOT NULL,
	`settings_version` integer NOT NULL,
	`zone_version` integer NOT NULL,
	`checked_at` integer NOT NULL,
	`cutoff_at` integer NOT NULL,
	`completed_at` integer,
	`outcome` text NOT NULL,
	`reason` text,
	`claim_id` text,
	`claim_until` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`uncertain` integer DEFAULT 0 NOT NULL,
	`first_attempt_at` integer,
	`last_attempt_at` integer,
	`last_tick` integer,
	`payload` text,
	`message_id` text,
	PRIMARY KEY(`company_id`, `local_date`),
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS `stock_summary_receipt_id` ON `stock_summary_receipts` (`id`);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `stock_summary_pending` ON `stock_summary_receipts` (`outcome`,`claim_until`);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS `stock_summary_settings` (
	`company_id` text PRIMARY KEY NOT NULL,
	`version` integer NOT NULL,
	`enabled` integer NOT NULL,
	`invalidated` integer DEFAULT 0 NOT NULL,
	`owner_id` text,
	`email` text,
	`actor` text NOT NULL,
	`changed_at` integer NOT NULL,
	FOREIGN KEY (`company_id`) REFERENCES `companies`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS `stock_summary_enabled` ON `stock_summary_settings` (`enabled`,`invalidated`);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stock_summary_consent_insert_audit AFTER INSERT ON stock_summary_settings
BEGIN
  INSERT INTO security_audit(id,company_id,actor,action,target,created)
  VALUES(lower(hex(randomblob(16))),NEW.company_id,NEW.actor,
    CASE WHEN NEW.enabled=1 THEN 'stock_summary.enabled' ELSE 'stock_summary.disabled' END ,
    'version '||NEW.version,NEW.changed_at);
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stock_summary_consent_update_audit AFTER UPDATE ON stock_summary_settings
BEGIN
  INSERT INTO security_audit(id,company_id,actor,action,target,created)
  VALUES(lower(hex(randomblob(16))),NEW.company_id,NEW.actor,
    CASE WHEN NEW.invalidated=1 THEN 'stock_summary.invalidated'
         WHEN NEW.enabled=1 THEN 'stock_summary.enabled' ELSE 'stock_summary.disabled' END ,
    'version '||NEW.version,NEW.changed_at);
END;
--> statement-breakpoint
-- Invalidation persists even if an old address or owner is restored. The owner can confirm again.
CREATE TRIGGER IF NOT EXISTS stock_summary_owner_added AFTER INSERT ON memberships
WHEN NEW.role='owner'
BEGIN
  UPDATE stock_summary_settings SET invalidated=1,version=version+1,actor='system',
    changed_at=CAST(strftime('%s','now') AS INTEGER)*1000
  WHERE company_id=NEW.company_id AND enabled=1 AND invalidated=0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stock_summary_owner_removed AFTER DELETE ON memberships
WHEN OLD.role='owner'
BEGIN
  UPDATE stock_summary_settings SET invalidated=1,version=version+1,actor='system',
    changed_at=CAST(strftime('%s','now') AS INTEGER)*1000
  WHERE company_id=OLD.company_id AND enabled=1 AND invalidated=0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stock_summary_owner_changed AFTER UPDATE OF role,company_id,user_id ON memberships
WHEN (OLD.role='owner' OR NEW.role='owner') AND
  (OLD.role IS NOT NEW.role OR OLD.company_id IS NOT NEW.company_id OR OLD.user_id IS NOT NEW.user_id)
BEGIN
  UPDATE stock_summary_settings SET invalidated=1,version=version+1,actor='system',
    changed_at=CAST(strftime('%s','now') AS INTEGER)*1000
  WHERE enabled=1 AND invalidated=0 AND
    ((OLD.role='owner' AND company_id=OLD.company_id) OR (NEW.role='owner' AND company_id=NEW.company_id));
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stock_summary_owner_email_changed AFTER UPDATE OF email,verified_at ON auth_users
WHEN OLD.email IS NOT NEW.email OR (OLD.verified_at>0 AND NEW.verified_at<=0)
BEGIN
  UPDATE stock_summary_settings SET invalidated=1,version=version+1,actor='system',
    changed_at=CAST(strftime('%s','now') AS INTEGER)*1000
  WHERE owner_id=OLD.id AND enabled=1 AND invalidated=0;
END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS stock_summary_owner_identity_removed AFTER DELETE ON auth_users
BEGIN
  UPDATE stock_summary_settings SET invalidated=1,version=version+1,actor='system',
    changed_at=CAST(strftime('%s','now') AS INTEGER)*1000
  WHERE owner_id=OLD.id AND enabled=1 AND invalidated=0;
END;
