CREATE TABLE `alert_deliveries` (
	`id` text PRIMARY KEY NOT NULL,
	`rule_id` text NOT NULL,
	`issue_id` text,
	`sent_at` integer NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`detail` text,
	FOREIGN KEY (`rule_id`) REFERENCES `alert_rules`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `alert_deliveries_cooldown_idx` ON `alert_deliveries` (`rule_id`,`issue_id`,`sent_at`);--> statement-breakpoint
CREATE INDEX `alert_deliveries_page_idx` ON `alert_deliveries` (`sent_at`,`id`);--> statement-breakpoint
CREATE TABLE `alert_rules` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`type` text NOT NULL,
	`config` text DEFAULT '{}' NOT NULL,
	`channel` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `alert_rules_unique_idx` ON `alert_rules` (`project_id`,`type`,`channel`);--> statement-breakpoint
CREATE TABLE `error_occurrences` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`session_id` text NOT NULL,
	`visitor_id` text NOT NULL,
	`ts` integer NOT NULL,
	`route` text,
	`message` text NOT NULL,
	`stack` text,
	`request_id` text,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`visitor_id`) REFERENCES `visitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `error_occurrences_page_idx` ON `error_occurrences` (`issue_id`,`ts`,`id`);--> statement-breakpoint
CREATE INDEX `error_occurrences_visitor_idx` ON `error_occurrences` (`issue_id`,`visitor_id`);--> statement-breakpoint
CREATE INDEX `error_occurrences_session_idx` ON `error_occurrences` (`session_id`,`ts`);--> statement-breakpoint
CREATE TABLE `issues` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`first_seen` integer NOT NULL,
	`last_seen` integer NOT NULL,
	`count` integer DEFAULT 0 NOT NULL,
	`users_affected` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `issues_fingerprint_idx` ON `issues` (`project_id`,`fingerprint`);--> statement-breakpoint
CREATE INDEX `issues_page_idx` ON `issues` (`project_id`,`last_seen`,`id`);--> statement-breakpoint
CREATE INDEX `issues_status_page_idx` ON `issues` (`project_id`,`status`,`last_seen`,`id`);--> statement-breakpoint
CREATE TABLE `requests` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`session_id` text,
	`request_id` text,
	`trace_id` text,
	`source` text NOT NULL,
	`method` text NOT NULL,
	`route` text NOT NULL,
	`status` integer NOT NULL,
	`duration_ms` integer DEFAULT 0 NOT NULL,
	`ts` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `requests_project_ts_idx` ON `requests` (`project_id`,`ts`);--> statement-breakpoint
CREATE INDEX `requests_session_ts_idx` ON `requests` (`session_id`,`ts`);--> statement-breakpoint
CREATE INDEX `requests_request_idx` ON `requests` (`project_id`,`request_id`);