import { expect, test } from 'vitest'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { input, setup, target } from './fixtures.mjs'

const continuation = (result, saved, changes) => ({ apiVersion: 'q4-workflow/v1', actor: 'operator', permitted: true,
  sourceKey: 'supplied:new-execution', resume: { workId: result.workId, revisionId: saved.revisionId, digest: saved.digest }, changes })

test.each([
  ['build', { target: { ...target, artifact: 'build-2' } }],
  ['environment', { target: { ...target, environment: 'other-test-library' } }],
  ['configuration', { target: { ...target, configuration: 'config-2' } }],
  ['material scope', { scope: 'a separately agreed scope' }],
  ['check oracle', { checks: input().checks.map(check => ({ ...check, oracle: 'New expected behavior' })) }],
])('changed %s creates related work without incompatible passes or duplicate replay', async (_name, changes) => {
  const dependencies = setup(), execute = dependencies.executor
  const first = await runFixConfirmation(input(), dependencies)
  const before = await dependencies.store.read(first.workId)
  const request = continuation(first, before, changes), executed = []
  const second = await runFixConfirmation(request, { ...dependencies, executor: async check => {
    executed.push(check.id)
    const observation = await execute(check), exact = changes.target ?? target
    return { ...observation, target: exact, evidence: observation.evidence.map(item => ({ ...item, target: exact })) }
  } })
  expect(second).toMatchObject({ exitCode: 0, verdict: 'confirmed' })
  expect(second.workId).not.toBe(first.workId)
  expect(executed).toEqual(['repro', 'regression-1', 'regression-2'])
  expect(await dependencies.store.read(first.workId)).toEqual(before)
  const related = await dependencies.store.read(second.workId)
  expect(related.snapshot.relatedIdentities).toContainEqual(expect.objectContaining({ id: first.workId, revisionId: first.revisionId }))
  expect(related.snapshot.jiraKey).toBe('TEST-1')
  expect(related.snapshot.attempts).toHaveLength(1)
  const replay = await runFixConfirmation(request, { ...dependencies, executor: () => { throw new Error('Executed replay') } })
  expect(replay).toMatchObject({ workId: second.workId, revisionId: second.revisionId, save: { replay: true } })
})

test.each([
  ['execution fingerprint', { changes: { executionFingerprint: 'executor-v2' } }, null],
  ['evidence fingerprint', { changes: { evidenceFingerprint: 'evidence-policy-v2' } }, null],
  ['inaccessible bytes', {}, async () => null],
  ['mismatched bytes', {}, async () => 'Changed retained bytes'],
  ['evidence read failure', {}, async () => { throw new Error('Not readable') }],
])('%s invalidates carry-forward while preserving history', async (_name, fields, evidenceReader) => {
  const dependencies = setup()
  const first = await runFixConfirmation(input(), dependencies)
  const before = await dependencies.store.read(first.workId), executed = []
  const request = { ...continuation(first, before, {}), ...fields }
  const second = await runFixConfirmation(request, { ...dependencies, evidenceReader,
    executor: async check => { executed.push(check.id); return { status: 'not-run', target, limitations: ['New proof unavailable'] } } })
  expect(second).toMatchObject({ workId: first.workId, verdict: 'inconclusive' })
  expect(executed).toEqual(['repro', 'regression-1', 'regression-2'])
  const after = await dependencies.store.read(first.workId)
  expect(after.history.slice(0, before.history.length)).toEqual(before.history)
  expect(after.snapshot.attempts[0].observations).toHaveLength(3)
})

test('fresh resume rereads source changes and cannot confirm a material conflict', async () => {
  const dependencies = setup()
  const first = await runFixConfirmation(input(), dependencies)
  const saved = await dependencies.store.read(first.workId)
  const reads = []
  const result = await runFixConfirmation(continuation(first, saved, {}), { ...dependencies, source: {
    read: async supplied => {
      reads.push(supplied.workId)
      return { receipt: { sourceId: 'source-new-version', status: 'partial', coverage: 'New supplied snapshot' },
        materialConflicts: ['Source now disputes target identity'] }
    } } })
  expect(reads).toEqual([first.workId])
  expect(result.verdict).toBe('inconclusive')
  expect((await dependencies.store.read(first.workId)).snapshot.sources.at(-1).sourceId).toBe('source-new-version')
})

test('changed bytes with stale integrity flags cannot be reused as a pass', async () => {
  const dependencies = setup()
  const first = await runFixConfirmation(input(), dependencies)
  const saved = await dependencies.store.read(first.workId)
  const changed = { ...saved.snapshot, observations: saved.snapshot.observations.map(item => ({ ...item,
    evidence: item.evidence.map(evidence => ({ ...evidence, inaccessible: true })) })) }
  const corrected = await dependencies.store.append({ id: first.workId, kind: 'fc-work', sourceKey: 'supplied:visibility-change',
    expectedRevision: saved.revisionId, payload: changed, actor: 'operator', recordedAt: dependencies.clock() })
  const executed = []
  const result = await runFixConfirmation(continuation(first, corrected, {}), { ...dependencies,
    executor: async check => { executed.push(check.id); return { status: 'not-run', target } } })
  expect(result.verdict).toBe('inconclusive')
  expect(executed).toHaveLength(3)
})

test('unknown execution or evidence fingerprint never authorizes carry-forward', async () => {
  for (const field of ['executionFingerprint', 'evidenceFingerprint']) {
    const dependencies = setup(), supplied = { ...input(), [field]: null }
    const first = await runFixConfirmation(supplied, dependencies)
    const saved = await dependencies.store.read(first.workId), executed = []
    const result = await runFixConfirmation(continuation(first, saved, {}), { ...dependencies,
      executor: async check => { executed.push(check.id); return { status: 'not-run', target } } })
    expect(result.verdict).toBe('inconclusive')
    expect(executed).toHaveLength(3)
  }
})

test('source reread receives the agreed changed target and scope before related execution', async () => {
  const dependencies = setup(), first = await runFixConfirmation(input(), dependencies)
  const saved = await dependencies.store.read(first.workId), reads = []
  await runFixConfirmation(continuation(first, saved, { scope: 'New agreed scope', target: { ...target, artifact: 'build-2' } }), {
    ...dependencies, source: { read: async request => { reads.push({ scope: request.scope, target: request.target })
      return { receipt: { sourceId: 'changed-source', status: 'partial', coverage: 'Changed target scope' } } } } })
  expect(reads).toEqual([{ scope: 'New agreed scope', target: { ...target, artifact: 'build-2' } }])
})
