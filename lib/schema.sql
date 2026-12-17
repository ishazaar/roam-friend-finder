CREATE TABLE IF NOT EXISTS `access` (
	`id` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`receiver` text NOT NULL,
	`expires` integer NOT NULL
);

CREATE INDEX IF NOT EXISTS `grants` ON `access` (`sender`);
CREATE INDEX IF NOT EXISTS `receivers` ON `access` (`receiver`);
CREATE TABLE IF NOT EXISTS `events` (
	`id` text PRIMARY KEY NOT NULL,
	`sender` text NOT NULL,
	`receiver` text NOT NULL,
	`kind` text NOT NULL,
	`body` text NOT NULL,
	`at` integer NOT NULL
);

CREATE INDEX IF NOT EXISTS `inbox` ON `events` (`receiver`,`at`);
CREATE INDEX IF NOT EXISTS `outbox` ON `events` (`sender`,`at`);
CREATE TABLE IF NOT EXISTS `links` (
	`id` text PRIMARY KEY NOT NULL,
	`a` text NOT NULL,
	`b` text NOT NULL,
	`accepted` integer DEFAULT 0 NOT NULL
);

CREATE INDEX IF NOT EXISTS `by_a` ON `links` (`a`);
CREATE INDEX IF NOT EXISTS `by_b` ON `links` (`b`);
CREATE TABLE IF NOT EXISTS `people` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`name` text NOT NULL,
	`avatar` text NOT NULL,
	`prefs` text DEFAULT '{}' NOT NULL,
	`session` text,
	`fix` text,
	`updated` integer DEFAULT 0 NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS `people_owner_unique` ON `people` (`owner`);
CREATE TABLE IF NOT EXISTS users(uid TEXT PRIMARY KEY, handle TEXT UNIQUE, salt TEXT, digest TEXT);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY, owner TEXT, expires INTEGER);
CREATE TABLE IF NOT EXISTS keysafe(
  owner TEXT PRIMARY KEY, pub TEXT NOT NULL UNIQUE, vault TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS privacy_schema(version INTEGER PRIMARY KEY);
