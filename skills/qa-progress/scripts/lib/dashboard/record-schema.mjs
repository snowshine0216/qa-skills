import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { syncSchema } from './sync/schema.mjs'
import { confirmationSchema } from './confirmations/schema.mjs'

const CURRENT_SCHEMA_VERSION = 5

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
  CREATE TABLE IF NOT EXISTS metric_targets(
    metric_id TEXT NOT NULL, effective_date TEXT NOT NULL, revision INTEGER NOT NULL,
    unit TEXT NOT NULL, value_json TEXT NOT NULL, reason TEXT NOT NULL,
    mutation_id TEXT NOT NULL, committed_at TEXT NOT NULL,
    PRIMARY KEY(metric_id, effective_date)
  );
  CREATE TABLE IF NOT EXISTS metric_target_history(
    metric_id TEXT NOT NULL, effective_date TEXT NOT NULL, event_revision INTEGER NOT NULL,
    mutation_id TEXT NOT NULL UNIQUE, request_hash TEXT NOT NULL, unit TEXT NOT NULL,
    value_json TEXT NOT NULL, reason TEXT NOT NULL, committed_at TEXT NOT NULL,
    result_json TEXT,
    PRIMARY KEY(metric_id, effective_date, event_revision)
  );
`

const envelopeSchema = `CREATE TABLE retained_source_envelopes(
  source_id TEXT NOT NULL, source_path TEXT NOT NULL, source_sha256 TEXT NOT NULL,
  envelope_json TEXT NOT NULL, coverage_json TEXT NOT NULL,
  PRIMARY KEY(source_id, source_path, source_sha256)
)`

const tableExists = (db, name) => Boolean(db.prepare(
  "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
).get(name))

function migrateEnvelopes(db) {
  if (!tableExists(db, 'retained_source_envelopes')) {
    db.exec(envelopeSchema)
    return
  }
  const primary = db.prepare('PRAGMA table_info(retained_source_envelopes)').all()
    .filter(column => column.pk).sort((a, b) => a.pk - b.pk).map(column => column.name)
  if (primary.join(',') === 'source_id,source_path,source_sha256') return
  db.exec(`ALTER TABLE retained_source_envelopes RENAME TO retained_source_envelopes_schema2;
    ${envelopeSchema};
    INSERT INTO retained_source_envelopes
      (source_id, source_path, source_sha256, envelope_json, coverage_json)
    SELECT source_id, source_path, source_sha256, envelope_json, coverage_json
      FROM retained_source_envelopes_schema2;
    DROP TABLE retained_source_envelopes_schema2;`)
}

function migrate(db) {
  db.exec(schema)
  const columns = db.prepare('PRAGMA table_info(retained_records)').all().map(column => column.name)
  if (!columns.includes('correction_json')) db.exec('ALTER TABLE retained_records ADD COLUMN correction_json TEXT')
  migrateEnvelopes(db)
  db.exec(syncSchema)
  db.exec(confirmationSchema)
  db.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION}`)
}

function assertSupportedSchema(db) {
  const version = db.prepare('PRAGMA user_version').get().user_version
  if (version <= CURRENT_SCHEMA_VERSION) return
  throw Object.assign(new Error('UNSUPPORTED_SCHEMA_VERSION'), {
    code: 'UNSUPPORTED_SCHEMA_VERSION', version,
  })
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

export function openRecordStore(dbPath, { databaseFactory = defaultDatabaseFactory, busyTimeoutMs = 0 } = {}) {
  if (!Number.isSafeInteger(busyTimeoutMs) || busyTimeoutMs < 0) throw new Error('INVALID_BUSY_TIMEOUT')
  mkdirSync(assertNoLinks(dirname(dbPath)), { recursive: true })
  const db = databaseFactory(assertNoLinks(dbPath))
  try {
    db.exec(`PRAGMA busy_timeout = ${busyTimeoutMs}`)
    assertSupportedSchema(db)
    db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; BEGIN IMMEDIATE')
    migrate(db)
    db.exec('COMMIT')
    return db
  } catch (error) { return rejectDatabase(db, error) }
}
