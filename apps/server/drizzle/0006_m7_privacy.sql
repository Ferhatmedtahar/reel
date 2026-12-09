CREATE TABLE `privacy_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`ts` integer NOT NULL,
	`kind` text NOT NULL,
	`actor` text NOT NULL,
	`project_id` text,
	`subject` text,
	`counts` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `privacy_audit_ts_idx` ON `privacy_audit` (`ts`,`id`);