import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { localFixture, localSource, catalog, member, startRequest } from './fixtures/local.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'
import { readRetainedRecord, correctRetainedRecord, clearRetainedCorrection } from '../../../lib/dashboard/record-store.mjs'

const cleanup = []
afterEach(() => cleanup.splice(0).reverse().forEach(close => close()))
function setup(sync) {
  const fixture = localFixture()
  cleanup.push(() => rmSync(fixture.root, { recursive: true, force: true }))
  const executor = createSyncExecutor({ ...fixture, sync })
  cleanup.push(() => executor.close())
  return { ...fixture, executor }
}
async function wait(executor, predicate = attempts => attempts.every(attempt => !['queued', 'running'].includes(attempt.state))) {
  for (let index = 0; index < 100; index += 1) {
    const attempts = executor.list()
    if (predicate(attempts)) return attempts
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('SYNC_DID_NOT_SETTLE')
}

it('retries only failed original descriptors after catalog and date drafts change, including lost retry response', async () => {
  const reads = []
  let fail = true
  const fixture = setup({ readSource: async input => {
    reads.push(input.captured.descriptor.id)
    if (input.captured.descriptor.id === 'B' && fail) throw new Error('INJECTED_READ_FAILURE')
    return readLocalSource(input)
  } })
  const sources = [localSource(fixture, 'A'), localSource(fixture, 'B', [member('2')])]
  catalog(fixture, sources)
  fixture.executor.start(startRequest())
  const [parent] = await wait(fixture.executor)
  expect(parent.state).toBe('partial')
  catalog(fixture, [localSource(fixture, 'C', [member('3')])])
  fail = false
  const command = { mutationId: ' retry 同步 ', parentAttemptId: parent.attemptId, expectedRevision: parent.revision }
  const child = fixture.executor.start(command, true)
  expect(fixture.executor.start(command, true)).toEqual(child)
  const [saved, original] = await wait(fixture.executor)
  expect(saved.state).toBe('succeeded')
  expect(saved.request).toMatchObject({ syncStart: '2026-10-01', syncEnd: '2026-10-27',
    requestedSources: [{ descriptor: sources[1] }], retainedSuccesses: [{ attemptId: parent.attemptId }] })
  expect(original).toEqual(parent)
  expect(reads.sort()).toEqual(['A', 'B', 'B'])
  expect(readRetainedRecord({ dbPath: fixture.appDbPath, recordId: 'jira:1001' }).revision).toBe(1)
  expect(() => fixture.executor.start({ ...command, mutationId: 'new', expectedRevision: 1 }, true)).toThrow('STALE_REVISION')
})

it.each(['success', 'failure'])('fences delayed old %s behind a newer failed attempt without losing prior evidence', async mode => {
  let release
  let delayed = false
  let failNew = false
  const held = new Promise(resolve => { release = resolve })
  const fixture = setup({ readSource: async input => {
    if (input.request.mutationId === 'old') {
      delayed = true
      await held
      if (mode === 'failure') throw new Error('OLD_FAILED')
    }
    if (failNew && input.request.mutationId === 'new') throw new Error('NEW_FAILED')
    return readLocalSource(input)
  } })
  catalog(fixture, [localSource(fixture)])
  fixture.executor.start(startRequest())
  const [prior] = await wait(fixture.executor)
  fixture.executor.start(startRequest({ mutationId: 'old', syncStart: '2026-10-26' }))
  await wait(fixture.executor, () => delayed)
  failNew = true
  fixture.executor.start(startRequest({ mutationId: 'new' }))
  await wait(fixture.executor, attempts => attempts[0].state === 'failed')
  release()
  const [newer, old, original] = await wait(fixture.executor)
  expect(old).toMatchObject({ state: 'superseded', sources: [{ receipt: { supersededBy: newer.attemptId } }] })
  expect(original).toEqual(prior)
  expect(readRetainedRecord({ dbPath: fixture.appDbPath, recordId: 'jira:1001' }).revision).toBe(1)
})

it('preserves correction conflict history across new blocked evidence and clears back to latest raw', async () => {
  const fixture = setup()
  catalog(fixture, [localSource(fixture, 'old')])
  fixture.executor.start(startRequest())
  await wait(fixture.executor)
  const correction = { dbPath: fixture.appDbPath, recordId: 'jira:1001', expectedRevision: 1,
    mutationId: 'owner-pass', reason: ' Owner checked ✓ ', value: 'ai-verify-pass' }
  correctRetainedRecord(correction)
  catalog(fixture, [localSource(fixture, 'new', [member('1001', { outcome: 'ai-verify-blocked' })], {
    observedAt: '2026-10-29T02:00:00Z',
  })])
  fixture.executor.start(startRequest({ mutationId: 'new' }))
  await wait(fixture.executor)
  expect(readRetainedRecord(correction)).toMatchObject({ revision: 3, rawValue: 'ai-verify-blocked',
    effectiveValue: 'ai-verify-pass', conflict: { active: true }, history: [{ reason: 'Owner checked ✓' }] })
  expect(clearRetainedCorrection({ ...correction, expectedRevision: 3, mutationId: 'clear' })).toMatchObject({
    revision: 4, effectiveValue: 'ai-verify-blocked', sourceRevisions: [{}, {}], history: [{}, {}],
  })
})

it('retains the prior successful source receipt and observation age when a newer read fails', async () => {
  let fail = false
  const fixture = setup({ readSource: async input => {
    if (fail) throw new Error('INJECTED_FAILURE')
    return readLocalSource(input)
  } })
  catalog(fixture, [localSource(fixture)])
  fixture.executor.start(startRequest())
  const [original] = await wait(fixture.executor)
  fail = true
  fixture.executor.start(startRequest({ mutationId: 'failing' }))
  const [failed] = await wait(fixture.executor)
  expect(failed.sources[0].receipt).toMatchObject({ reason: 'INJECTED_FAILURE', lastSuccessful: {
    attemptId: original.attemptId, receipt: original.sources[0].receipt,
  } })
})
