import { afterEach, expect, it } from 'vitest'
import { rmSync } from 'node:fs'
import { localFixture, localSource, catalog, member, startRequest } from './fixtures/local.mjs'
import { startAttempt } from '../../../lib/dashboard/sync/start.mjs'
import { completeSource, markRunning } from '../../../lib/dashboard/sync/transition.mjs'
import { readLocalSource } from '../../../lib/dashboard/sync/local.mjs'
import { listAttempts } from '../../../lib/dashboard/sync/read.mjs'
import { readCalendarEvidence } from '../../../lib/dashboard/record-store.mjs'
import { createSyncExecutor } from '../../../lib/dashboard/sync/executor.mjs'

const roots = []
afterEach(() => roots.splice(0).forEach(root => rmSync(root, { recursive: true, force: true })))
function setup() {
  const fixture = localFixture()
  roots.push(fixture.root)
  const descriptor = localSource(fixture)
  catalog(fixture, [descriptor])
  return { ...fixture, dbPath: fixture.appDbPath, executorId: 'atomic-owner', clock: () => '2026-10-29T01:00:00Z' }
}
async function operation(context, request = startRequest()) {
  const { attempt } = startAttempt(context, request)
  const captured = attempt.request.requestedSources[0]
  const row = markRunning(context, attempt.attemptId, captured.sourceKey)
  const result = await readLocalSource({ root: context.root, captured, request: attempt.request })
  return { attemptId: attempt.attemptId, sourceKey: captured.sourceKey, expectedRevision: row.revision,
    state: 'succeeded', ...result }
}

it('rolls source envelope, records and success receipt back together; a repeated terminal operation replays exactly', async () => {
  const context = setup()
  const result = await operation(context)
  expect(() => completeSource({ ...context, fault: () => { throw new Error('PRE_COMMIT') } }, result)).toThrow('PRE_COMMIT')
  expect(readCalendarEvidence(context)).toEqual({ records: [], sources: [] })
  expect(listAttempts(context.dbPath)[0].sources[0]).toMatchObject({ state: 'running', receipt: null })
  const saved = completeSource(context, result)
  expect(completeSource(context, result)).toEqual(saved)
  expect(() => completeSource(context, { ...result, receipt: { ...result.receipt, reason: 'CHANGED' } }))
    .toThrow('TERMINAL_RESULT_CONFLICT')
  expect(readCalendarEvidence(context)).toMatchObject({ records: [{ revision: 1 }], sources: [{}] })
})

it('allows distinct source units to commit independently while a newer generation fences a late old success', async () => {
  const context = setup()
  const old = await operation(context)
  const b = localSource(context, 'B', [member('2')])
  catalog(context, [b])
  const other = await operation(context, startRequest({ mutationId: 'other' }))
  completeSource(context, other)
  completeSource(context, old)
  expect(readCalendarEvidence(context).records).toHaveLength(2)
  const newer = await operation(context, startRequest({ mutationId: 'newer' }))
  expect(completeSource(context, newer).retainedItems).toBe(1)
})

it('records a source identity conflict as a durable failed receipt and preserves the original envelope', async () => {
  const context = setup()
  completeSource(context, await operation(context))
  catalog(context, [localSource(context, ' retained 源 ', [member('1001', { outcome: 'ai-verify-blocked' })])])
  let error
  const executor = createSyncExecutor({ root: context.root, appDbPath: context.dbPath, sync: { onError: value => { error = value } } })
  executor.start(startRequest({ mutationId: 'conflicting' }))
  for (let count = 0; count < 30; count += 1) {
    if (error || executor.list()[0].state === 'failed') break
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  const [failed] = executor.list()
  expect(failed).toMatchObject({ state: 'failed', sources: [{ receipt: { reason: 'SOURCE_ID_CONFLICT' } }] })
  expect(readCalendarEvidence(context).records[0]).toMatchObject({ revision: 1, rawValue: 'ai-verify-failed' })
  executor.close()
})
