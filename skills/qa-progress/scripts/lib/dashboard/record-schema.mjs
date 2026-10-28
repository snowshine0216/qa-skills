import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'

const schema = `
  CREATE TABLE IF NOT EXISTS retained_records(
    id TEXT PRIMARY KEY, revision INTEGER NOT NULL, stream TEXT NOT NULL,
    kind TEXT NOT NULL, record_key TEXT NOT NULL, current_source_revision INTEGER NOT NULL,
    correction_json TEXT
  );
  CREATE TABLE IF NOT EXISTS retained_source_revisions(
    record_id TEXT NOT NULL, source_revision INTEGER NOT NULL, source_id TEXT NOT NULL,
    source_path TEXT NOT NULL, source_sha256 TEXT NOT NULL, item_sha256 TEXT NOT NULL,
    observed_at TEXT, item_json TEXT NOT NULL,
    PRIMARY KEY(record_id, source_revision), UNIQUE(record_id, source_id, item_sha256)
  );
  CREATE TABLE IF NOT EXISTS retained_correction_history(
    record_id TEXT NOT NULL, event_revision INTEGER NOT NULL, mutation_id TEXT NOT NULL UNIQUE,
    request_hash TEXT NOT NULL, action TEXT NOT NULL, value_json TEXT, reason TEXT NOT NULL,
    committed_at TEXT NOT NULL, result_json TEXT,
    PRIMARY KEY(record_id, event_revision)
  );
`

function migrate(db) {
  db.exec(schema)
  const columns = db.prepare('PRAGMA table_info(retained_records)').all().map(column => column.name)
  if (!columns.includes('correction_json')) db.exec('ALTER TABLE retained_records ADD COLUMN correction_json TEXT')
  db.exec('PRAGMA user_version = 1')
}

function defaultDatabaseFactory(dbPath) {
  const { DatabaseSync } = loadNodeSqlite()
  return new DatabaseSync(dbPath)
}

function rejectDatabase(db, error) {
  try { db.exec('ROLLBACK') } catch {}
  try { db.close() } catch {}
  throw error
}

export function openRecordStore(dbPath, { databaseFactory = defaultDatabaseFactory } = {}) {
  mkdirSync(assertNoLinks(dirname(dbPath)), { recursive: true })
  const db = databaseFactory(assertNoLinks(dbPath))
  try {
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; BEGIN IMMEDIATE')
    migrate(db)
    db.exec('COMMIT')
    return db
  } catch (error) { return rejectDatabase(db, error) }
}
