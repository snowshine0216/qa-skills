import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createProcessMutex } from '../../processMutex.mjs'
import { loadNodeSqlite } from '../../nodeSqlite.mjs'

let root
let reader
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'process-mutex-commit-')) })
afterEach(() => {
  vi.restoreAllMocks()
  reader?.close()
  reader = undefined
  rmSync(root, { recursive: true, force: true })
})

const holdReader = path => {
  const { DatabaseSync } = loadNodeSqlite()
  reader = new DatabaseSync(path, { timeout: 0 })
  reader.exec('BEGIN')
  reader.prepare('SELECT * FROM mutex_owner').all()
}

it('finishes once a real reader releases commit contention without repeating the operation', async () => {
  const mutex = createProcessMutex(root, 'commit', { lockAttempts: 50, retryMs: 2 })
  let calls = 0
  let release
  const result = mutex.run(async ({ assertOwned }) => {
    calls += 1
    assertOwned()
    holdReader(mutex.path)
    release = setTimeout(() => reader.exec('ROLLBACK'), 30)
    return 'published once'
  })
  try {
    await expect(result).resolves.toBe('published once')
    expect(calls).toBe(1)
    await expect(mutex.run(async () => 'next owner')).resolves.toBe('next owner')
  } finally {
    clearTimeout(release)
  }
})

it('exhausts the commit budget visibly, then releases ownership after the reader clears', async () => {
  const mutex = createProcessMutex(root, 'exhaustion', { lockAttempts: 3, retryMs: 5 })
  let calls = 0
  const waits = vi.spyOn(globalThis, 'setTimeout')
  const result = mutex.run(async () => {
    calls += 1
    holdReader(mutex.path)
    return 'already published'
  })
  await expect(result).rejects.toMatchObject({ code: 'ERR_SQLITE_ERROR', errcode: 5 })
  expect(waits.mock.calls.filter(([, milliseconds]) => milliseconds === 5)).toHaveLength(2)
  expect(calls).toBe(1)
  reader.exec('ROLLBACK')
  await expect(mutex.run(async ({ assertOwned }) => {
    assertOwned()
    return 'new owner'
  })).resolves.toBe('new owner')
})

it('propagates a real non-busy commit constraint failure without rerunning publication', async () => {
  const mutex = createProcessMutex(root, 'constraint', { lockAttempts: 3, retryMs: 5 })
  await mutex.run(async () => 'initialize')
  const { DatabaseSync } = loadNodeSqlite()
  const setup = new DatabaseSync(mutex.path)
  setup.exec(`
    CREATE TABLE parent (id TEXT PRIMARY KEY);
    CREATE TABLE child (parent_id TEXT REFERENCES parent(id) DEFERRABLE INITIALLY DEFERRED);
    CREATE TRIGGER invalid_owner_delete AFTER DELETE ON mutex_owner
    BEGIN INSERT INTO child VALUES ('missing-parent'); END;
  `)
  setup.close()
  const waits = vi.spyOn(globalThis, 'setTimeout')
  let calls = 0
  await expect(mutex.run(async () => { calls += 1; return 'published' }))
    .rejects.toMatchObject({ code: 'ERR_SQLITE_ERROR', errstr: 'constraint failed' })
  expect(calls).toBe(1)
  expect(waits.mock.calls.filter(([, milliseconds]) => milliseconds === 5)).toHaveLength(0)
  const repair = new DatabaseSync(mutex.path)
  repair.exec('DROP TRIGGER invalid_owner_delete')
  repair.close()
  await expect(mutex.run(async () => 'recovered')).resolves.toBe('recovered')
})
