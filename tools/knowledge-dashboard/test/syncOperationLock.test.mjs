import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createSyncOperationLock, OperationLockBusyError } from '../lib/syncOperationLock.mjs'

const roots = []
const freshRoot = () => {
  const root = mkdtempSync(join(tmpdir(), 'sync-operation-lock-'))
  roots.push(root)
  return root
}
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))

const legacyOwner = overrides => ({
  schema_version: 1,
  run_id: 'legacy-sync',
  mode: 'start',
  pid: 4242,
  token: 'legacy-token',
  acquired_at: '2026-08-05T00:00:00.000Z',
  ...overrides,
})
const seed = (root, owner) => {
  mkdirSync(root, { recursive: true })
  writeFileSync(join(root, 'operation.lock'), `${JSON.stringify(owner, null, 2)}\n`)
}

describe('shared dashboard operation lock', () => {
  it('reclaims a legacy schema-v1 owner only when its PID is definitely dead', async () => {
    const root = freshRoot()
    seed(root, legacyOwner())
    const lock = createSyncOperationLock({
      syncRoot: root, host: 'local-test', processStart: 'caller-start',
      readProcessStart: async () => null, processIsAlive: () => false,
    })

    expect(await lock.inspect()).toMatchObject({ state: 'stale', owner: { run_id: 'legacy-sync' } })
    expect(await lock.reclaimStale()).toMatchObject({ reclaimed: true })
    expect(await lock.current()).toBe(null)
  })

  it('preserves a live legacy schema-v1 owner whose process start cannot be compared', async () => {
    const root = freshRoot()
    const owner = legacyOwner()
    seed(root, owner)
    const lock = createSyncOperationLock({
      syncRoot: root, host: 'local-test', processStart: 'caller-start',
      readProcessStart: async () => 'some-live-start', processIsAlive: () => true,
    })

    expect(await lock.inspect()).toMatchObject({ state: 'unverifiable', owner })
    await expect(lock.acquire({ runId: 'replacement', mode: 'start', operation: 'sync' }))
      .rejects.toBeInstanceOf(OperationLockBusyError)
    expect(await lock.current()).toEqual(owner)
  })

  it.each([
    ['truncated JSON', '{"schema_version":'],
    ['invalid owner shape', '{"schema_version":2}'],
  ])('treats %s as unverifiable and never removes it', async (_label, contents) => {
    const root = freshRoot()
    mkdirSync(root, { recursive: true })
    const path = join(root, 'operation.lock')
    writeFileSync(path, contents)
    const lock = createSyncOperationLock({
      syncRoot: root, host: 'local-test', processStart: 'caller-start',
    })

    expect(await lock.inspect()).toMatchObject({ state: 'unverifiable', malformed: true })
    await expect(lock.acquire({ runId: 'replacement', mode: 'start' }))
      .rejects.toBeInstanceOf(OperationLockBusyError)
    expect(readFileSync(path, 'utf8')).toBe(contents)
  })

  it('keeps a replacement that begins after the stale owner token is read', async () => {
    const root = freshRoot()
    seed(root, {
      ...legacyOwner(), schema_version: 2, operation_id: 'old', operation_type: 'evaluation-replay',
      host: 'local-test', process_start: 'old-start',
    })
    let replacementAttempted
    const attempted = new Promise(resolve => { replacementAttempted = resolve })
    let replacementPromise
    const replacement = createSyncOperationLock({
      syncRoot: root, host: 'local-test', pid: 4555, processStart: 'replacement-start',
      readProcessStart: async pid => pid === 4555 ? 'replacement-start' : null,
      processIsAlive: () => false,
      fenceOptions: { beforeAcquireAttempt: async () => replacementAttempted() },
    })
    const stale = createSyncOperationLock({
      syncRoot: root, host: 'local-test', processStart: 'caller-start',
      readProcessStart: async () => null, processIsAlive: () => false,
      afterOwnerRead: async ({ purpose }) => {
        if (purpose !== 'reclaim') return
        replacementPromise = replacement.acquire({
          runId: 'replacement', mode: 'start', operation: 'evaluation-replay',
        })
        await attempted
      },
    })

    expect(await stale.reclaimStale()).toMatchObject({ reclaimed: true })
    const replacementLease = await replacementPromise
    expect(await replacement.current()).toMatchObject({
      operation_id: 'replacement', token: replacementLease.owner.token,
    })
    await replacementLease.release()
  })

  it('never exposes the destination lock path until the complete claim is durable', async () => {
    const root = freshRoot()
    let temporaryReady
    const ready = new Promise(resolve => { temporaryReady = resolve })
    let publish
    const gate = new Promise(resolve => { publish = resolve })
    const lock = createSyncOperationLock({
      syncRoot: root, host: 'local-test', processStart: 'caller-start',
      afterTemporaryWritten: async () => { temporaryReady(); await gate },
    })

    const pending = lock.acquire({ runId: 'atomic-owner', mode: 'start', operation: 'sync' })
    await ready
    expect(() => readFileSync(join(root, 'operation.lock'), 'utf8')).toThrow(/ENOENT/)
    expect(readdirSync(root).some(name => name.includes('.operation.lock.') && name.endsWith('.tmp'))).toBe(true)
    publish()
    const lease = await pending
    expect(JSON.parse(readFileSync(join(root, 'operation.lock'), 'utf8'))).toEqual(lease.owner)
    await lease.release()
  })
})
