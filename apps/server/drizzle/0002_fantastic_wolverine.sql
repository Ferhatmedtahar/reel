CREATE TABLE `replay_chunks` (
	`session_id` text NOT NULL,
	`seq` integer NOT NULL,
	`project_id` text NOT NULL,
	`first_ts` integer NOT NULL,
	`last_ts` integer NOT NULL,
	`event_count` integer NOT NULL,
	`has_snapshot` integer NOT NULL,
	`bytes` integer NOT NULL,
	`storage_key` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`session_id`, `seq`),
	FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `replay_chunks_retention_idx` ON `replay_chunks` (`project_id`,`first_ts`);