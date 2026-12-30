import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(here, '..', 'data');
mkdirSync(dataDir, { recursive: true });
const dbPath = resolve(process.env.MEDENTRY_DB_PATH || resolve(dataDir, 'phase1.sqlite'));

export const databaseIdentity = createHash('sha256').update(dbPath).digest('hex');

export const db = new DatabaseSync(dbPath);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS attempts (
    id TEXT PRIMARY KEY,
    activity_type TEXT NOT NULL CHECK(activity_type IN ('practice','subtest','full')),
    label TEXT NOT NULL,
    definition_id TEXT,
    section TEXT,
    mode TEXT NOT NULL CHECK(mode IN ('timed','untimed')),
    status TEXT NOT NULL CHECK(status IN ('active','transition','submitted')),
    bank_version TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    submitted_at TEXT,
    deadline INTEGER,
    active_started_at INTEGER,
    timing_version INTEGER,
    elapsed_seconds INTEGER NOT NULL DEFAULT 0,
    current_index INTEGER NOT NULL DEFAULT 0,
    visited_indexes TEXT NOT NULL DEFAULT '[]',
    practice_reserved INTEGER NOT NULL DEFAULT 0,
    practice_filter TEXT,
    current_section INTEGER NOT NULL DEFAULT 0,
    transition_pending INTEGER NOT NULL DEFAULT 0,
    question_ids TEXT NOT NULL,
    responses TEXT NOT NULL DEFAULT '{}',
    flags TEXT NOT NULL DEFAULT '[]',
    locked_sections TEXT NOT NULL DEFAULT '[]',
    score_json TEXT,
    review_json TEXT,
    review_meta TEXT NOT NULL DEFAULT '{}'
  );
  CREATE INDEX IF NOT EXISTS idx_attempts_updated_at ON attempts(updated_at DESC);
`);

const attemptColumns = db.prepare('PRAGMA table_info(attempts)').all() as Array<{ name: string }>;
if (!attemptColumns.some((column) => column.name === 'active_started_at')) {
  db.exec('ALTER TABLE attempts ADD COLUMN active_started_at INTEGER');
}
if (!attemptColumns.some((column) => column.name === 'timing_version')) {
  db.exec('ALTER TABLE attempts ADD COLUMN timing_version INTEGER');
}
if (!attemptColumns.some((column) => column.name === 'visited_indexes')) {
  db.exec("ALTER TABLE attempts ADD COLUMN visited_indexes TEXT NOT NULL DEFAULT '[]'");
}

if (!attemptColumns.some(column => column.name === 'practice_reserved')) {
  db.exec('ALTER TABLE attempts ADD COLUMN practice_reserved INTEGER NOT NULL DEFAULT 0');
}
if (!attemptColumns.some(column => column.name === 'practice_filter')) {
  db.exec('ALTER TABLE attempts ADD COLUMN practice_filter TEXT');
}

export function resetForTests() {
  db.exec('DELETE FROM attempts');
}
