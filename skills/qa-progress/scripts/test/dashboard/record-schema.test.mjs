import { afterEach, expect, it } from 'vitest'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { openRecordStore } from '../../lib/dashboard/record-schema.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

function fixture() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'avm-record-schema-')))
  roots.push(root)
  return { dbPath: join(root, 'metrics.sqlite') }
}

it('supports a real database construction seam while leaving successful handles caller-owned', () => {
  const { DatabaseSync } = loadNodeSqlite()
  const f = fixture()
  const handles = []
  const db = openRecordStore(f.dbPath, { databaseFactory: path => {
    const handle = new DatabaseSync(path)
    handles.push(handle)
    return handle
  } })
  expect(handles).toEqual([db])
  expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 })
  db.close()
  expect(() => db.prepare('SELECT 1').get()).toThrow()
})

function trackedDatabase(DatabaseSync, path, captured) {
  const actual = new DatabaseSync(path)
  const entry = { actual, closeCalls: 0, execErrors: [] }
  captured.push(entry)
  return {
    exec(sql) {
      try { return actual.exec(sql) }
      catch (error) { entry.execErrors.push(error); throw error }
    },
    prepare: actual.prepare.bind(actual),
    close() { entry.closeCalls += 1; return actual.close() },
  }
}

it('closes every real rejected handle and preserves the original locked initialization error', () => {
  const { DatabaseSync } = loadNodeSqlite()
  const f = fixture()
  const initial = openRecordStore(f.dbPath)
  initial.exec('CREATE TABLE durable_marker(value TEXT); INSERT INTO durable_marker VALUES (\'before-lock\')')
  initial.close()
  const holder = new DatabaseSync(f.dbPath)
  holder.exec('BEGIN IMMEDIATE')
  const captured = []
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      let thrown
      try {
        openRecordStore(f.dbPath, { databaseFactory: path => trackedDatabase(DatabaseSync, path, captured) })
      } catch (error) { thrown = error }
      expect(thrown).toBe(captured[attempt].execErrors[0])
    }
    expect(captured).toHaveLength(3)
    for (const entry of captured) {
      expect(entry.closeCalls).toBe(1)
      expect(() => entry.actual.prepare('SELECT 1').get()).toThrow()
    }
  } finally {
    for (const entry of captured) if (entry.actual.isOpen) entry.actual.close()
    holder.exec('ROLLBACK')
    holder.close()
  }
  const reopened = openRecordStore(f.dbPath)
  expect(reopened.prepare('SELECT value FROM durable_marker').get()).toEqual({ value: 'before-lock' })
  reopened.close()
})

it('rolls back and closes a real handle when migration fails after BEGIN', () => {
  const { DatabaseSync } = loadNodeSqlite()
  const f = fixture()
  const incompatible = new DatabaseSync(f.dbPath)
  incompatible.exec(`CREATE VIEW retained_records AS SELECT 'bad' AS id;
    CREATE TABLE durable_marker(value TEXT); INSERT INTO durable_marker VALUES ('before-migration');`)
  incompatible.close()
  const captured = []
  let thrown
  try {
    openRecordStore(f.dbPath, { databaseFactory: path => trackedDatabase(DatabaseSync, path, captured) })
  } catch (error) { thrown = error }
  expect(thrown).toBe(captured[0].execErrors[0])
  expect(captured[0].closeCalls).toBe(1)
  expect(() => captured[0].actual.prepare('SELECT 1').get()).toThrow()

  const repaired = new DatabaseSync(f.dbPath)
  repaired.exec('DROP VIEW retained_records')
  repaired.close()
  const reopened = openRecordStore(f.dbPath)
  expect(reopened.prepare('SELECT value FROM durable_marker').get()).toEqual({ value: 'before-migration' })
  expect(reopened.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 })
  reopened.close()
})

it('rejects an unknown future schema without changing its version or data', () => {
  const { DatabaseSync } = loadNodeSqlite()
  const f = fixture()
  const future = new DatabaseSync(f.dbPath)
  future.exec(`PRAGMA user_version = 77;
    CREATE TABLE future_marker(value TEXT);
    INSERT INTO future_marker VALUES ('retained');`)
  future.close()
  const captured = []
  let opened, error
  try {
    opened = openRecordStore(f.dbPath, {
      databaseFactory: path => trackedDatabase(DatabaseSync, path, captured),
    })
  } catch (caught) { error = caught }
  if (opened) opened.close()

  expect(error).toMatchObject({ code: 'UNSUPPORTED_SCHEMA_VERSION', version: 77 })
  expect(captured[0].closeCalls).toBe(1)
  const unchanged = new DatabaseSync(f.dbPath)
  expect(unchanged.prepare('PRAGMA user_version').get()).toEqual({ user_version: 77 })
  expect(unchanged.prepare('SELECT value FROM future_marker').get()).toEqual({ value: 'retained' })
  unchanged.close()
})

function v4Store(f) {
  const v5 = openRecordStore(f.dbPath)
  v5.exec(`DROP TABLE metric_targets; DROP TABLE metric_target_history;
    INSERT INTO retained_records VALUES ('jira:1', 2, 'rtt', 'verification', 'SYN-1', 1, '{"value":"ai-verify-pass"}');
    INSERT INTO retained_correction_history VALUES ('jira:1', 2, 'mut-v4', 'hash', 'correct', '"ai-verify-pass"', 'Owner', '2026-10-01T00:00:00Z', '{}');
    INSERT INTO sync_mutations VALUES ('sync-v4', 'hash', '{"receipt":true}');
    PRAGMA user_version = 4`)
  v5.close()
}
const tables = db => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(row => row.name)

it('upgrades a schema v4 store to v5 preserving records, corrections and receipts and adding empty target tables', () => {
  const f = fixture()
  v4Store(f)
  const { DatabaseSync } = loadNodeSqlite()
  const raw = new DatabaseSync(f.dbPath)
  expect(raw.prepare('PRAGMA user_version').get()).toEqual({ user_version: 4 })
  expect(tables(raw)).not.toContain('metric_targets')
  raw.close()
  const db = openRecordStore(f.dbPath)
  expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 })
  expect(db.prepare('SELECT id, revision, correction_json FROM retained_records').all()).toEqual([
    { id: 'jira:1', revision: 2, correction_json: '{"value":"ai-verify-pass"}' }])
  expect(db.prepare('SELECT mutation_id FROM retained_correction_history').all()).toEqual([{ mutation_id: 'mut-v4' }])
  expect(db.prepare('SELECT mutation_id FROM sync_mutations').all()).toEqual([{ mutation_id: 'sync-v4' }])
  expect(db.prepare('SELECT COUNT(*) AS n FROM metric_targets').get()).toEqual({ n: 0 })
  expect(db.prepare('SELECT COUNT(*) AS n FROM metric_target_history').get()).toEqual({ n: 0 })
  db.close()
})

it('reopening a v5 store is a no-op that keeps acknowledged targets', () => {
  const f = fixture()
  v4Store(f)
  const first = openRecordStore(f.dbPath)
  first.exec(`INSERT INTO metric_targets VALUES ('rtt-outcomes', '2026-10-15', 1, 'u', '0', 'r', 'm', 't')`)
  first.close()
  const second = openRecordStore(f.dbPath)
  expect(second.prepare('PRAGMA user_version').get()).toEqual({ user_version: 5 })
  expect(second.prepare('SELECT metric_id, value_json FROM metric_targets').all()).toEqual([
    { metric_id: 'rtt-outcomes', value_json: '0' }])
  expect(second.prepare('SELECT COUNT(*) AS n FROM retained_records').get()).toEqual({ n: 1 })
  second.close()
})
