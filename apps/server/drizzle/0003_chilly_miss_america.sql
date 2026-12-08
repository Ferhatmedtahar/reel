CREATE TABLE `heatmap_cells` (
	`project_id` text NOT NULL,
	`route` text NOT NULL,
	`viewport` text NOT NULL,
	`day` integer NOT NULL,
	`kind` text NOT NULL,
	`x` integer NOT NULL,
	`y` integer NOT NULL,
	`count` integer NOT NULL,
	PRIMARY KEY(`project_id`, `route`, `viewport`, `kind`, `day`, `x`, `y`),
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
