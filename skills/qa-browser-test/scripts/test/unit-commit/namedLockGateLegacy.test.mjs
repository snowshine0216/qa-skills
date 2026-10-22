import { afterEach, expect, it } from 'vitest'
import { chmod, readFile, writeFile } from 'node:fs/promises'
import { hostname } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { withNamedLockGate } from '../../lib/unit-commit/namedLockGate.mjs'
import { cleanup, dead, expectEmpty, fixture, options } from './namedLockGateNative.fixtures.mjs'

const roots = []
afterEach(() => cleanup(roots))
const live = { pid: process.pid, hostname: hostname(), token: 'live-owner', acquired_at: 0 }
const foreign = { ...live, hostname: 'synthetic-other-host' }
const hostKey = (host) => createHash('sha256').update(host).digest('hex').slice(0, 12)
const actor = (holder) => `.owner-${hostKey(holder.hostname)}-${holder.pid}-${randomUUID()}`
const versioned = (holder) => ({ ...holder, token: randomUUID(), protocol_version: 1 })
const proof = (gate, holder) => `${gate}.claim-${hostKey(holder.hostname)}-${holder.pid}-${holder.token}`

it.each([
  ['live canonical', '', live], ['foreign canonical', '', foreign],
  ['live encoded actor, stale payload', actor(live), dead],
  ['foreign encoded actor, corrupt payload', actor(foreign), null],
  ['dead encoded actor, live payload', actor(dead), live],
  ['dead encoded actor, foreign payload', actor(dead), foreign],
  ['unencoded live payload', '.owner-legacy', live],
  ['versioned foreign with proof', '', versioned(foreign)],
  ['versioned local with proof', '', versioned(live)],
  ['incomplete versioned live metadata', '', { ...versioned(live), acquired_at: undefined }],
  ['unknown version live metadata', '', { ...versioned(live), protocol_version: 2 }],
])('conservatively holds %s without rewriting it', async (_name, suffix, holder) => {
  const { lock, gate } = await fixture(roots)
  const path = `${gate}${suffix}`
  const bytes = holder ? JSON.stringify(holder) : '{broken'
  await writeFile(path, bytes)
  if (holder?.protocol_version === 1 && holder.acquired_at !== undefined) await writeFile(proof(gate, holder), bytes)
  let calls = 0
  await expect(withNamedLockGate(lock, () => { calls += 1 }, { ...options, timeoutMs: 25 }))
    .rejects.toMatchObject({ code: 'LOCK_TIMEOUT' })
  expect(calls).toBe(0)
  expect(await readFile(path, 'utf8')).toBe(bytes)
})

it.each([
  ['dead canonical', '', dead], ['corrupt canonical', '', null],
  ['corrupt tombstone', '.owner-corrupt', null],
  ['dead actor with dead payload', actor(dead), dead],
  ['retired local versioned token with live PID', '', versioned(live)],
  ['retired foreign versioned token', '', versioned(foreign)],
])('recovers %s and cleans artifacts', async (_name, suffix, holder) => {
  const { dir, lock, gate } = await fixture(roots)
  await writeFile(`${gate}${suffix}`, holder ? JSON.stringify(holder) : '')
  let calls = 0
  await withNamedLockGate(lock, () => { calls += 1 }, options)
  expect(calls).toBe(1)
  await expectEmpty(dir)
})

it('surfaces proof read errors rather than interpreting them as token retirement', async () => {
  const { lock, gate } = await fixture(roots)
  const holder = versioned(live)
  await writeFile(gate, JSON.stringify(holder))
  const path = proof(gate, holder)
  await writeFile(path, JSON.stringify(holder))
  await chmod(path, 0)
  try {
    await expect(withNamedLockGate(lock, () => { throw new Error('must not enter') }, options))
      .rejects.toMatchObject({ code: 'EACCES' })
  } finally { await chmod(path, 0o600) }
})

it('does not infer retirement from a mismatched readable proof', async () => {
  const { lock, gate } = await fixture(roots)
  const holder = versioned(live)
  await writeFile(gate, JSON.stringify(holder))
  await writeFile(proof(gate, holder), JSON.stringify({ ...holder, token: randomUUID() }))
  await expect(withNamedLockGate(lock, () => 'must not enter', { ...options, timeoutMs: 25 }))
    .rejects.toMatchObject({ code: 'LOCK_TIMEOUT' })
})

it('retires and cleans after an operation throws without executing it twice', async () => {
  const { dir, lock } = await fixture(roots)
  let calls = 0
  await expect(withNamedLockGate(lock, () => { calls += 1; throw new Error('operation failed') }, options))
    .rejects.toThrow('operation failed')
  expect(calls).toBe(1)
  await expectEmpty(dir)
})
