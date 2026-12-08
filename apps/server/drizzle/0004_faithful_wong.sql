CREATE TABLE `logs` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`session_id` text,
	`trace_id` text,
	`source` text NOT NULL,
	`level` text NOT NULL,
	`message` text NOT NULL,
	`attrs` text DEFAULT '{}' NOT NULL,
	`route` text,
	`ts` integer NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `logs_project_ts_idx` ON `logs` (`project_id`,`ts`);--> statement-breakpoint
CREATE INDEX `logs_trace_idx` ON `logs` (`project_id`,`trace_id`);--> statement-breakpoint
CREATE INDEX `logs_session_ts_idx` ON `logs` (`session_id`,`ts`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_error_occurrences` (
	`id` text PRIMARY KEY NOT NULL,
	`issue_id` text NOT NULL,
	`session_id` text,
	`visitor_id` text,
	`ts` integer NOT NULL,
	`route` text,
	`message` text NOT NULL,
	`stack` text,
	`request_id` text,
	`trace_id` text,
	`source` text DEFAULT 'browser' NOT NULL,
	FOREIGN KEY (`issue_id`) REFERENCES `issues`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`visitor_id`) REFERENCES `visitors`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
INSERT INTO `__new_error_occurrences`("id", "issue_id", "session_id", "visitor_id", "ts", "route", "message", "stack", "request_id", "trace_id", "source") SELECT "id", "issue_id", "session_id", "visitor_id", "ts", "route", "message", "stack", "request_id", NULL, 'browser' FROM `error_occurrences`;--> statement-breakpoint
DROP TABLE `error_occurrences`;--> statement-breakpoint
ALTER TABLE `__new_error_occurrences` RENAME TO `error_occurrences`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `error_occurrences_page_idx` ON `error_occurrences` (`issue_id`,`ts`,`id`);--> statement-breakpoint
CREATE INDEX `error_occurrences_visitor_idx` ON `error_occurrences` (`issue_id`,`visitor_id`);--> statement-breakpoint
CREATE INDEX `error_occurrences_session_idx` ON `error_occurrences` (`session_id`,`ts`);--> statement-breakpoint
CREATE INDEX `error_occurrences_trace_idx` ON `error_occurrences` (`trace_id`);--> statement-breakpoint
CREATE INDEX `requests_trace_idx` ON `requests` (`project_id`,`trace_id`);