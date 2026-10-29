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
  expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 3 })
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
  expect(reopened.prepare('PRAGMA user_version').get()).toEqual({ user_version: 3 })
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
