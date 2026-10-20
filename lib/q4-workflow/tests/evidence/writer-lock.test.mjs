import { afterEach, expect, test } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { createEvidenceStore } from '../../evidence/store.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// T13-F2 (GitHub #1043): a killed writer must not leave the store busy forever. The lock names its owner (PID,
// host, time); a lock whose PID is dead on this host, or whose owner cannot be checked and is older than the stale
// threshold, is removed with a warning and acquiring is retried once. A live writer's lock is never broken.
const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
const root = () => { const path = mkdtempSync(join(realpathSync(tmpdir()), 'q4-lock-')); roots.push(path); return path }
const request = () => ({ id: 'work-case', kind: 'fc-work', expectedRevision: null, sourceKey: 'supplied:1',
  payload: { state: 'unknown', reason: 'Not measured' }, actor: 'operator', recordedAt: '2026-10-12T10:00:00+08:00' })

const MINUTE = 60 * 1000
const lockOf = path => join(path, '.writer-lock')
const deadPid = () => spawnSync(process.execPath, ['-e', ''], { timeout: NODE_TIMEOUT_MS }).pid
const plantLock = (path, owner, { ageMs = 0, raw } = {}) => {
  mkdirSync(lockOf(path))
  if (owner || raw !== undefined) writeFileSync(join(lockOf(path), 'owner.json'), raw ?? JSON.stringify(owner))
  const at = new Date(Date.now() - ageMs)
  utimesSync(lockOf(path), at, at)
}
const ownerAt = (pid, host, ageMs) => ({ pid, hostname: host, acquiredAt: new Date(Date.now() - ageMs).toISOString() })
function storeAt(path, lock = {}) {
  const warnings = []
  return { warnings, store: createEvidenceStore({ fixtureRoot: path, lock: { warn: message => warnings.push(message), ...lock } }) }
}
const leftovers = path => readdirSync(path).filter(name => name.startsWith('.writer-lock'))

test('T13-F2 AC1 a killed writer (lock with a dead PID on this host) is removed with a warning; the next write succeeds', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const { store, warnings } = storeAt(path)
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved', replay: false })
  expect(warnings).toEqual([expect.stringMatching(/^stale lock removed \(dead-pid: pid \d+ on .+\)$/)])
  expect(leftovers(path)).toEqual([])
})

test.each([
  ['an owner on another host', ownerAt(4242, 'synthetic-other-host', 11 * MINUTE), {}],
  ['an empty legacy lock (no owner)', null, { ageMs: 11 * MINUTE }],
  ['an unreadable owner file', null, { ageMs: 11 * MINUTE, raw: 'not json' }],
  ['an owner on this host without a usable PID', { ...ownerAt(0, hostname(), 11 * MINUTE), pid: 'synthetic' }, { ageMs: 11 * MINUTE }],
])('T13-F2 AC2 a lock older than the threshold whose PID cannot be checked (%s) is broken and retried', async (_, owner, planted) => {
  const path = root()
  plantLock(path, owner, planted)
  const { store, warnings } = storeAt(path)
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(warnings).toEqual([expect.stringMatching(/^stale lock removed \(expired: /)])
  expect(leftovers(path)).toEqual([])
})

test.each([
  ['a live PID on this host, even an old lock', ownerAt(process.pid, hostname(), 60 * MINUTE), {}],
  ['a PID on this host owned by another user (pid 1), even an old lock', ownerAt(1, hostname(), 60 * MINUTE), {}],
  ['a fresh lock on another host', ownerAt(4242, 'synthetic-other-host', 1 * MINUTE), {}],
  ['a fresh empty legacy lock', null, {}],
  ['a fresh unreadable owner file', null, { raw: '' }],
])('T13-F2 AC3 %s still gives STORE_BUSY and the lock is left as it was', async (_, owner, planted) => {
  const path = root()
  plantLock(path, owner, planted)
  const before = existsSync(join(lockOf(path), 'owner.json')) ? readFileSync(join(lockOf(path), 'owner.json'), 'utf8') : null
  const { store, warnings } = storeAt(path)
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(warnings).toEqual([])
  expect(existsSync(join(lockOf(path), 'owner.json')) ? readFileSync(join(lockOf(path), 'owner.json'), 'utf8') : null).toBe(before)
  expect(existsSync(join(path, 'work-case.json'))).toBe(false)
})

test('T13-F2 the stale threshold is configurable (default 10 minutes)', async () => {
  const path = root()
  plantLock(path, ownerAt(4242, 'synthetic-other-host', 6 * MINUTE))
  await expect(storeAt(path).store.append(request())).rejects.toThrow('STORE_BUSY')
  const { store, warnings } = storeAt(path, { staleAfterMs: 5 * MINUTE })
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(warnings).toHaveLength(1)
})

test('T13-F2 a writer names itself in the lock while it writes and removes the lock afterwards', async () => {
  const path = root()
  let owner = null
  const store = createEvidenceStore({ fixtureRoot: path, fault: point => {
    if (point === 'beforeCommit') owner = JSON.parse(readFileSync(join(lockOf(path), 'owner.json'), 'utf8'))
  } })
  await store.append(request())
  expect(owner).toEqual({ pid: process.pid, hostname: hostname(), acquiredAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/) })
  expect(leftovers(path)).toEqual([])
})

test('T13-F2 race: when another breaker replaced the stale lock with a live one first, the live lock is kept (STORE_BUSY)', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const live = JSON.stringify(ownerAt(process.pid, hostname(), 0))
  const { store, warnings } = storeAt(path, { fault: point => {
    if (point !== 'beforeBreak') return
    rmSync(lockOf(path), { recursive: true })
    mkdirSync(lockOf(path)); writeFileSync(join(lockOf(path), 'owner.json'), live)
  } })
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(readFileSync(join(lockOf(path), 'owner.json'), 'utf8')).toBe(live)
  expect(warnings).toEqual([])
  expect(leftovers(path)).toEqual(['.writer-lock'])
})

test('T13-F2 race: when another breaker removed the stale lock first, this writer takes the free lock', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const { store } = storeAt(path, { fault: point => { if (point === 'beforeBreak') rmSync(lockOf(path), { recursive: true }) } })
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(leftovers(path)).toEqual([])
})

test('T13-F2 the retry is once: a lock taken again right after the break gives STORE_BUSY', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const { store, warnings } = storeAt(path, { fault: point => {
    if (point === 'afterBreak') plantLock(path, ownerAt(process.pid, hostname(), 0))
  } })
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(warnings).toHaveLength(1)
  expect(JSON.parse(readFileSync(join(lockOf(path), 'owner.json'), 'utf8')).pid).toBe(process.pid)
})

test('T13-F2 race: an expired empty legacy lock replaced by a fresh empty one meanwhile is kept (STORE_BUSY)', async () => {
  const path = root()
  plantLock(path, null, { ageMs: 11 * MINUTE })
  const { store, warnings } = storeAt(path, { fault: point => {
    if (point === 'beforeBreak') { rmSync(lockOf(path), { recursive: true }); mkdirSync(lockOf(path)) }
  } })
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(warnings).toEqual([])
  expect(leftovers(path)).toEqual(['.writer-lock'])
})
