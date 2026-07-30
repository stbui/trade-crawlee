CREATE TABLE `apify_actor` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '',
	`tags` text DEFAULT '[]' NOT NULL,
	`category` text DEFAULT 'custom' NOT NULL,
	`icon` text DEFAULT '',
	`input_schema` text DEFAULT '{}' NOT NULL,
	`dataset_schema` text DEFAULT '{}',
	`output_schema` text DEFAULT '{}',
	`run_config` text DEFAULT '{}' NOT NULL,
	`source_type` text DEFAULT 'script' NOT NULL,
	`source_code` text DEFAULT '',
	`http_template` text DEFAULT '{}',
	`status` text DEFAULT 'draft' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`default_dataset_id` text DEFAULT '',
	`default_kv_store_id` text DEFAULT '',
	`default_request_queue_id` text DEFAULT '',
	`is_public` integer DEFAULT 0 NOT NULL,
	`total_runs` integer DEFAULT 0 NOT NULL,
	`last_run_at` text DEFAULT '',
	`last_run_status` text DEFAULT '',
	`created_by` text DEFAULT 'system',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `apify_actor_version` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`actor_id` text NOT NULL,
	`version` integer NOT NULL,
	`source_code` text DEFAULT '',
	`input_schema` text DEFAULT '{}',
	`run_config` text DEFAULT '{}',
	`http_template` text DEFAULT '{}',
	`change_note` text DEFAULT '',
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_version_actor` ON `apify_actor_version` (`actor_id`,`version`);--> statement-breakpoint
CREATE TABLE `apify_api_token` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`token` text NOT NULL,
	`user_id` text NOT NULL,
	`scopes` text DEFAULT '*' NOT NULL,
	`status` text DEFAULT 'NORMAL' NOT NULL,
	`last_used_at` text DEFAULT '',
	`expires_at` text DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `apify_bookmark` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`actor_id` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `apify_dataset_item` (
	`id` text PRIMARY KEY NOT NULL,
	`dataset_id` text NOT NULL,
	`data` text DEFAULT '{}' NOT NULL,
	`index` integer DEFAULT 0 NOT NULL,
	`hash` text DEFAULT '' NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_dsi_dataset` ON `apify_dataset_item` (`dataset_id`);--> statement-breakpoint
CREATE INDEX `idx_apify_dsi_idx` ON `apify_dataset_item` (`dataset_id`,`index`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_apify_dsi_hash` ON `apify_dataset_item` (`dataset_id`,`hash`);--> statement-breakpoint
CREATE TABLE `apify_dataset` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '',
	`actor_id` text NOT NULL,
	`run_id` text DEFAULT '',
	`item_count` integer DEFAULT 0,
	`cleaned` integer DEFAULT 0,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `apify_issue` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`severity` text DEFAULT 'medium' NOT NULL,
	`reporter` text DEFAULT 'system',
	`description` text DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_issue_actor` ON `apify_issue` (`actor_id`);--> statement-breakpoint
CREATE INDEX `idx_apify_issue_status` ON `apify_issue` (`status`);--> statement-breakpoint
CREATE TABLE `apify_kv_store` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`actor_id` text DEFAULT '',
	`key` text NOT NULL,
	`value` text DEFAULT '' NOT NULL,
	`content_type` text DEFAULT 'json',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_apify_kv_key` ON `apify_kv_store` (`id`,`key`);--> statement-breakpoint
CREATE INDEX `idx_apify_kv_actor` ON `apify_kv_store` (`actor_id`);--> statement-breakpoint
CREATE TABLE `apify_request_queue_item` (
	`id` text PRIMARY KEY NOT NULL,
	`queue_id` text NOT NULL,
	`url` text NOT NULL,
	`unique_key` text NOT NULL,
	`method` text DEFAULT 'GET',
	`headers` text DEFAULT '{}',
	`payload` text DEFAULT '',
	`priority` integer DEFAULT 0,
	`status` text DEFAULT 'pending',
	`retry_count` integer DEFAULT 0,
	`max_retries` integer DEFAULT 3,
	`error` text DEFAULT '',
	`handled_at` text DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_rqi_queue` ON `apify_request_queue_item` (`queue_id`);--> statement-breakpoint
CREATE INDEX `idx_apify_rqi_status` ON `apify_request_queue_item` (`status`);--> statement-breakpoint
CREATE INDEX `idx_apify_rqi_unique` ON `apify_request_queue_item` (`queue_id`,`unique_key`);--> statement-breakpoint
CREATE TABLE `apify_request_queue` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '',
	`actor_id` text NOT NULL,
	`run_id` text DEFAULT '',
	`total_request_count` integer DEFAULT 0,
	`handled_request_count` integer DEFAULT 0,
	`pending_request_count` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_rq_actor` ON `apify_request_queue` (`actor_id`);--> statement-breakpoint
CREATE TABLE `apify_review` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`author` text NOT NULL,
	`rating` integer DEFAULT 5 NOT NULL,
	`text` text DEFAULT '',
	`helpful_count` integer DEFAULT 0 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_review_actor` ON `apify_review` (`actor_id`);--> statement-breakpoint
CREATE TABLE `apify_run_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`run_id` text NOT NULL,
	`level` text DEFAULT 'info' NOT NULL,
	`message` text NOT NULL,
	`detail` text DEFAULT '{}',
	`timestamp` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_log_run` ON `apify_run_log` (`run_id`,`timestamp`);--> statement-breakpoint
CREATE INDEX `idx_apify_log_level` ON `apify_run_log` (`level`);--> statement-breakpoint
CREATE TABLE `apify_run` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`run_number` integer DEFAULT 1 NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`trigger_type` text DEFAULT 'manual' NOT NULL,
	`input` text DEFAULT '{}',
	`output` text DEFAULT '{}',
	`started_at` text DEFAULT '',
	`finished_at` text DEFAULT '',
	`duration_ms` integer DEFAULT 0,
	`run_time_secs` real DEFAULT 0,
	`memory_mb` real DEFAULT 0,
	`items_count` integer DEFAULT 0,
	`requests_count` integer DEFAULT 0,
	`retry_count` integer DEFAULT 0,
	`dataset_id` text DEFAULT '',
	`kv_store_id` text DEFAULT '',
	`request_queue_id` text DEFAULT '',
	`error` text DEFAULT '',
	`status_message` text DEFAULT '',
	`user_id` text DEFAULT '',
	`config_snapshot` text DEFAULT '{}',
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `apify_schedule` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '',
	`cron_expression` text DEFAULT '' NOT NULL,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`is_enabled` integer DEFAULT 1 NOT NULL,
	`is_exclusive` integer DEFAULT 0 NOT NULL,
	`actions` text DEFAULT '[]',
	`last_run_at` text DEFAULT '',
	`next_run_at` text DEFAULT '',
	`created_by` text DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_schedule_created_by` ON `apify_schedule` (`created_by`);--> statement-breakpoint
CREATE TABLE `apify_task` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '',
	`input` text DEFAULT '{}',
	`schedule_id` text DEFAULT '',
	`is_public` integer DEFAULT 0 NOT NULL,
	`created_by` text DEFAULT '' NOT NULL,
	`total_runs` integer DEFAULT 0 NOT NULL,
	`last_run_at` text DEFAULT '',
	`last_run_status` text DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_task_actor` ON `apify_task` (`actor_id`);--> statement-breakpoint
CREATE INDEX `idx_apify_task_created_by` ON `apify_task` (`created_by`);--> statement-breakpoint
CREATE TABLE `apify_webhook` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`actor_id` text DEFAULT '' NOT NULL,
	`event_type` text DEFAULT 'RUN.FINISHED' NOT NULL,
	`request_url` text DEFAULT '' NOT NULL,
	`request_method` text DEFAULT 'POST' NOT NULL,
	`request_headers` text DEFAULT '{}',
	`request_body` text DEFAULT '',
	`is_enabled` integer DEFAULT 1 NOT NULL,
	`last_called_at` text DEFAULT '',
	`call_count` integer DEFAULT 0 NOT NULL,
	`last_status` text DEFAULT '',
	`created_by` text DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_webhook_actor` ON `apify_webhook` (`actor_id`);--> statement-breakpoint
CREATE TABLE `kv` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text DEFAULT '' NOT NULL,
	`updated_at` integer NOT NULL
);
