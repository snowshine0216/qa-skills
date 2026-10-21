import { afterEach, expect, test } from 'vitest'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createEvidenceStore } from '../../evidence/store.mjs'
import { NODE_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

// T13-F2 (GitHub #1043): a killed writer must not leave the store busy forever. The lock names its owner (PID,
// host, time, token); a lock whose PID is dead on this host, or whose owner cannot be checked and is older than the
// stale threshold, is removed with a warning and acquiring is retried once. A live writer's lock is never broken.
// Breaking happens under a separate break mutex, and a writer removes only the lock that still carries its token.
const roots = []
afterEach(() => roots.splice(0).forEach(root => { chmodTree(root); rmSync(root, { recursive: true, force: true }) }))
const root = () => { const path = mkdtempSync(join(realpathSync(tmpdir()), 'q4-lock-')); roots.push(path); return path }
const chmodTree = path => { for (const name of ['', '.writer-lock', '.writer-lock/owner.json']) if (existsSync(join(path, name))) chmodSync(join(path, name), 0o700) }
const request = () => ({ id: 'work-case', kind: 'fc-work', expectedRevision: null, sourceKey: 'supplied:1',
  payload: { state: 'unknown', reason: 'Not measured' }, actor: 'operator', recordedAt: '2026-10-12T10:00:00+08:00' })

const MINUTE = 60 * 1000
const STAMPEDE = fileURLToPath(new URL('./fixtures/lock-stampede.mjs', import.meta.url))
const lockOf = path => join(path, '.writer-lock')
const breakMutexOf = path => join(path, '.writer-lock.break')
const ownerFileOf = path => join(lockOf(path), 'owner.json')
const deadPid = () => spawnSync(process.execPath, ['-e', ''], { timeout: NODE_TIMEOUT_MS }).pid
const backdate = (file, ageMs) => { const at = new Date(Date.now() - ageMs); utimesSync(file, at, at) }
const plantLock = (path, owner, { ageMs = 0, raw } = {}) => {
  mkdirSync(lockOf(path))
  if (owner || raw !== undefined) writeFileSync(ownerFileOf(path), raw ?? JSON.stringify(owner))
  backdate(lockOf(path), ageMs)
}
const ownerAt = (pid, host, ageMs) => ({ pid, hostname: host, acquiredAt: new Date(Date.now() - ageMs).toISOString() })
function storeAt(path, lock = {}) {
  const warnings = []
  return { warnings, store: createEvidenceStore({ fixtureRoot: path, lock: { warn: message => warnings.push(message), ...lock } }) }
}
const leftovers = path => readdirSync(path).filter(name => name.startsWith('.writer-lock'))
const busyWarning = path => expect.stringMatching(new RegExp(`^store busy: ${lockOf(path)} is held \\(`))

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
  ['an owner on this host with PID 0', ownerAt(0, hostname(), 11 * MINUTE), { ageMs: 11 * MINUTE }],
  ['an owner on this host with a negative PID', ownerAt(-1, hostname(), 11 * MINUTE), { ageMs: 11 * MINUTE }],
  ['an owner on another host stamped far in the future', ownerAt(4242, 'synthetic-other-host', -365 * 24 * 60 * MINUTE), {}],
  ['an empty legacy lock with a future time', null, { ageMs: -24 * 60 * MINUTE }],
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
  ['a lock on another host whose clock runs slightly ahead', ownerAt(4242, 'synthetic-other-host', -1 * MINUTE), {}],
  ['a fresh empty legacy lock', null, {}],
  ['a fresh unreadable owner file', null, { raw: '' }],
])('T13-F2 AC3 %s still gives STORE_BUSY naming the lock, and the lock is left as it was', async (_, owner, planted) => {
  const path = root()
  plantLock(path, owner, planted)
  const before = existsSync(ownerFileOf(path)) ? readFileSync(ownerFileOf(path), 'utf8') : null
  const { store, warnings } = storeAt(path)
  await expect(store.append(request())).rejects.toMatchObject({ message: 'STORE_BUSY', lockPath: lockOf(path) })
  expect(warnings).toEqual([busyWarning(path)])
  expect(existsSync(ownerFileOf(path)) ? readFileSync(ownerFileOf(path), 'utf8') : null).toBe(before)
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

test('T13-F2 a writer names itself in the lock with a random token while it writes and removes the lock afterwards', async () => {
  const path = root()
  const owners = []
  const store = createEvidenceStore({ fixtureRoot: path, fault: point => {
    if (point === 'beforeCommit') owners.push(JSON.parse(readFileSync(ownerFileOf(path), 'utf8')))
  } })
  await store.append(request())
  await store.append({ ...request(), expectedRevision: (await store.read('work-case')).revisionId, sourceKey: 'supplied:2',
    payload: { state: 'unknown', reason: 'Measured later' } })
  expect(owners[0]).toEqual({ pid: process.pid, hostname: hostname(), acquiredAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT.*Z$/),
    token: expect.stringMatching(/^[0-9a-f-]{36}$/) })
  expect(owners[1].token).not.toBe(owners[0].token)
  expect(leftovers(path)).toEqual([])
})

test('T13-F2 B1 a writer whose lock was replaced while it wrote leaves the other lock alone', async () => {
  const path = root()
  const other = JSON.stringify({ ...ownerAt(process.pid, hostname(), 0), token: 'synthetic-other-token' })
  const store = createEvidenceStore({ fixtureRoot: path, fault: point => {
    if (point !== 'beforeCommit') return
    rmSync(lockOf(path), { recursive: true })
    mkdirSync(lockOf(path)); writeFileSync(ownerFileOf(path), other)
  } })
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(readFileSync(ownerFileOf(path), 'utf8')).toBe(other)
})

test('T13-F2 B1 while another process holds the break mutex, a stale lock is not broken (STORE_BUSY)', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const before = readFileSync(ownerFileOf(path), 'utf8')
  mkdirSync(breakMutexOf(path))
  const { store, warnings } = storeAt(path)
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(warnings).toEqual([busyWarning(path)])
  expect(readFileSync(ownerFileOf(path), 'utf8')).toBe(before)
  expect(leftovers(path).sort()).toEqual(['.writer-lock', '.writer-lock.break'])
})

test('T13-F2 B1 a break mutex left by a killed breaker expires after 30 seconds', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  mkdirSync(breakMutexOf(path))
  backdate(breakMutexOf(path), 31 * 1000)
  const { store, warnings } = storeAt(path)
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(warnings).toEqual([expect.stringMatching(/^stale lock removed \(dead-pid: /)])
  expect(leftovers(path)).toEqual([])
})

// The 12-writer x 3 s stampede returns when its last writer exits, so it outlives its 3 s on a loaded host.
// Measured: 1x max 3.3 s, 4x max 11 s, 8x p90 15.6 s / max >=20 s (it hit the shared 20 s NODE_TIMEOUT_MS).
// 30000 + the 5000 setup headroom fits the 35000 testTimeout (lib/spawnTimeoutBudget.mjs).
const STAMPEDE_TIMEOUT_MS = 30000

test('T13-F2 B1 stampede: writers killed while holding the lock never leave two live holders at once', () => {
  const store = root()
  const log = join(root(), 'stampede.log')
  const run = spawnSync(process.execPath, [STAMPEDE, store, log, '12', '3000', '0.05'], { encoding: 'utf8', timeout: STAMPEDE_TIMEOUT_MS })
  expect(run.status, run.stderr).toBe(0)
  const summary = JSON.parse(run.stdout)
  expect(summary).toMatchObject({ overlaps: 0, errors: {} })
  expect(summary.kills).toBeGreaterThan(0)
  expect(summary.breaks).toBeGreaterThan(0)
})

test('T13-F2 B1 stampede: a lone writer whose time is up before it starts still dies holding the lock, and its replacement breaks it', () => {
  const store = root()
  const log = join(root(), 'stampede.log')
  const run = spawnSync(process.execPath, [STAMPEDE, store, log, '1', '0', '0'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
  expect(run.status, run.stderr).toBe(0)
  expect(JSON.parse(run.stdout)).toMatchObject({ kills: 1, breaks: 1, overlaps: 0, errors: {} })
})

test('T13-F2 race: when another breaker replaced the stale lock with a live one first, the live lock is kept (STORE_BUSY)', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const live = JSON.stringify(ownerAt(process.pid, hostname(), 0))
  const { store, warnings } = storeAt(path, { fault: point => {
    if (point !== 'beforeBreak') return
    rmSync(lockOf(path), { recursive: true })
    mkdirSync(lockOf(path)); writeFileSync(ownerFileOf(path), live)
  } })
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(readFileSync(ownerFileOf(path), 'utf8')).toBe(live)
  expect(warnings).toEqual([busyWarning(path)])
  expect(leftovers(path)).toEqual(['.writer-lock'])
})

test('T13-F2 race: when another breaker removed the stale lock first, this writer takes the free lock', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const { store } = storeAt(path, { fault: point => { if (point === 'beforeBreak') rmSync(lockOf(path), { recursive: true }) } })
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(leftovers(path)).toEqual([])
})

test('T13-F2 race: when the busy lock is released before it is read, this writer takes the free lock', async () => {
  const path = root()
  plantLock(path, ownerAt(process.pid, hostname(), 0))
  const { store, warnings } = storeAt(path, { fault: point => { if (point === 'lockBusy') rmSync(lockOf(path), { recursive: true }) } })
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(warnings).toEqual([])
  expect(leftovers(path)).toEqual([])
})

test('T13-F2 a writer that cannot write its owner file removes its new lock and fails', async () => {
  const path = root()
  const { store } = storeAt(path, { fault: point => { if (point === 'lockCreated') writeFileSync(ownerFileOf(path), '') } })
  await expect(store.append(request())).rejects.toMatchObject({ code: 'EEXIST' })
  expect(leftovers(path)).toEqual([])
})

test('T13-F2 N1 an owner file that cannot be read counts as owner unknown and follows the age rule', async () => {
  const killed = ownerAt(deadPid(), hostname(), 0)
  const fresh = root()
  plantLock(fresh, killed)
  chmodSync(ownerFileOf(fresh), 0o000)
  await expect(storeAt(fresh).store.append(request())).rejects.toThrow('STORE_BUSY')
  const old = root()
  plantLock(old, killed, { ageMs: 11 * MINUTE })
  chmodSync(ownerFileOf(old), 0o000)
  const { store, warnings } = storeAt(old)
  expect((await store.append(request())).receipt).toMatchObject({ status: 'saved' })
  expect(warnings).toEqual(['stale lock removed (expired: owner unknown)'])
})

test('T13-F2 the retry is once: a lock taken again right after the break gives STORE_BUSY', async () => {
  const path = root()
  plantLock(path, ownerAt(deadPid(), hostname(), 0))
  const { store, warnings } = storeAt(path, { fault: point => {
    if (point === 'afterBreak') plantLock(path, ownerAt(process.pid, hostname(), 0))
  } })
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(warnings).toEqual([expect.stringMatching(/^stale lock removed /), busyWarning(path)])
  expect(JSON.parse(readFileSync(ownerFileOf(path), 'utf8')).pid).toBe(process.pid)
})

test('T13-F2 race: an expired empty legacy lock replaced by a fresh empty one meanwhile is kept (STORE_BUSY)', async () => {
  const path = root()
  plantLock(path, null, { ageMs: 11 * MINUTE })
  const { store, warnings } = storeAt(path, { fault: point => {
    if (point === 'beforeBreak') { rmSync(lockOf(path), { recursive: true }); mkdirSync(lockOf(path)) }
  } })
  await expect(store.append(request())).rejects.toThrow('STORE_BUSY')
  expect(warnings).toEqual([busyWarning(path)])
  expect(leftovers(path)).toEqual(['.writer-lock'])
})
