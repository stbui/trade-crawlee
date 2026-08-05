CREATE TABLE `apify_crawler` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text DEFAULT '' NOT NULL,
	`description` text DEFAULT '',
	`start_urls` text DEFAULT '[]' NOT NULL,
	`allowed_domains` text DEFAULT '[]' NOT NULL,
	`sitemap_url` text DEFAULT '',
	`respect_robots` integer DEFAULT 1 NOT NULL,
	`per_host_delay_ms` integer DEFAULT 800 NOT NULL,
	`max_concurrency` integer DEFAULT 5 NOT NULL,
	`max_pages_per_run` integer DEFAULT 20000 NOT NULL,
	`refresh_interval_days` integer DEFAULT 7 NOT NULL,
	`timeout_sec` integer DEFAULT 3600 NOT NULL,
	`retry_config` text DEFAULT '{}' NOT NULL,
	`snapshot_policy` text DEFAULT '{}' NOT NULL,
	`parse_rules` text DEFAULT '[]' NOT NULL,
	`proxy_urls` text DEFAULT '[]' NOT NULL,
	`browser_config` text DEFAULT 'null',
	`status` text DEFAULT 'active' NOT NULL,
	`default_dataset_id` text DEFAULT '',
	`total_runs` integer DEFAULT 0 NOT NULL,
	`last_run_at` text DEFAULT '',
	`last_run_status` text DEFAULT '',
	`created_by` text DEFAULT 'system',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_apify_crawler_created_by` ON `apify_crawler` (`created_by`);--> statement-breakpoint
CREATE INDEX `idx_apify_crawler_status` ON `apify_crawler` (`status`);--> statement-breakpoint
CREATE TABLE `apify_site_url` (
	`id` text PRIMARY KEY NOT NULL,
	`crawler_id` text DEFAULT '',
	`site_id` text NOT NULL,
	`url` text NOT NULL,
	`url_normalized` text NOT NULL,
	`status` text DEFAULT 'queued' NOT NULL,
	`depth` integer DEFAULT 0 NOT NULL,
	`priority` integer DEFAULT 0 NOT NULL,
	`referrer` text DEFAULT '',
	`redirect_to` text DEFAULT '',
	`last_sha256` text DEFAULT '',
	`last_fetched_at` text DEFAULT '',
	`next_fetch_at` text DEFAULT '',
	`retry_count` integer DEFAULT 0 NOT NULL,
	`max_retries` integer DEFAULT 3 NOT NULL,
	`error` text DEFAULT '',
	`discovered_at` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_apify_site_url_site_url` ON `apify_site_url` (`site_id`,`url_normalized`);--> statement-breakpoint
CREATE INDEX `idx_apify_site_url_status` ON `apify_site_url` (`site_id`,`status`);--> statement-breakpoint
CREATE TABLE `apify_snapshot` (
	`id` text PRIMARY KEY NOT NULL,
	`crawler_id` text DEFAULT '',
	`site_id` text NOT NULL,
	`url_id` text DEFAULT '',
	`url` text NOT NULL,
	`final_url` text DEFAULT '',
	`status_code` integer DEFAULT 0 NOT NULL,
	`mime_type` text DEFAULT '',
	`charset` text DEFAULT '',
	`sha256` text NOT NULL,
	`size` integer DEFAULT 0 NOT NULL,
	`gz_size` integer DEFAULT 0 NOT NULL,
	`stored_path` text NOT NULL,
	`response_headers` text DEFAULT '{}',
	`fetched_at` text NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`parse_status` text DEFAULT 'pending' NOT NULL,
	`parse_error` text DEFAULT '',
	`parsed_at` text DEFAULT '',
	`dataset_id` text DEFAULT '',
	`dataset_item_id` text DEFAULT '',
	`created_at` text NOT NULL,
	`updated_at` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_apify_snapshot_sha` ON `apify_snapshot` (`sha256`);--> statement-breakpoint
CREATE INDEX `idx_apify_snapshot_site` ON `apify_snapshot` (`site_id`,`fetched_at`);--> statement-breakpoint
CREATE INDEX `idx_apify_snapshot_parse` ON `apify_snapshot` (`site_id`,`parse_status`);--> statement-breakpoint
CREATE TABLE `apify_user` (
	`id` text PRIMARY KEY NOT NULL,
	`username` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `apify_user_username_unique` ON `apify_user` (`username`);--> statement-breakpoint
CREATE UNIQUE INDEX `apify_user_email_unique` ON `apify_user` (`email`);--> statement-breakpoint
CREATE TABLE `audit_log` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`actor` text DEFAULT '' NOT NULL,
	`action` text NOT NULL,
	`entity_type` text DEFAULT '' NOT NULL,
	`entity_id` text DEFAULT '',
	`detail` text DEFAULT '{}',
	`ip` text DEFAULT '',
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_audit_entity` ON `audit_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_created` ON `audit_log` (`created_at`);--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_apify_kv_store` (
	`id` text NOT NULL,
	`name` text NOT NULL,
	`actor_id` text DEFAULT '',
	`key` text NOT NULL,
	`value` text DEFAULT '' NOT NULL,
	`content_type` text DEFAULT 'json',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	PRIMARY KEY(`id`, `key`)
);
--> statement-breakpoint
INSERT INTO `__new_apify_kv_store`("id", "name", "actor_id", "key", "value", "content_type", "created_at", "updated_at") SELECT "id", "name", "actor_id", "key", "value", "content_type", "created_at", "updated_at" FROM `apify_kv_store`;--> statement-breakpoint
DROP TABLE `apify_kv_store`;--> statement-breakpoint
ALTER TABLE `__new_apify_kv_store` RENAME TO `apify_kv_store`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `idx_apify_kv_actor` ON `apify_kv_store` (`actor_id`);--> statement-breakpoint
DROP INDEX `idx_apify_rqi_unique`;--> statement-breakpoint
CREATE UNIQUE INDEX `idx_apify_rqi_unique` ON `apify_request_queue_item` (`queue_id`,`unique_key`);--> statement-breakpoint
ALTER TABLE `apify_dataset` ADD `crawler_id` text DEFAULT '';--> statement-breakpoint
ALTER TABLE `apify_run` ADD `crawler_id` text DEFAULT '';--> statement-breakpoint
ALTER TABLE `apify_run` ADD `task_id` text DEFAULT '';--> statement-breakpoint
ALTER TABLE `apify_run` ADD `updated_at` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `apify_task` ADD `crawler_id` text DEFAULT '';--> statement-breakpoint
ALTER TABLE `apify_webhook` ADD `crawler_id` text DEFAULT '';