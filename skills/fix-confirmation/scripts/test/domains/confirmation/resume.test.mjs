import { expect, test } from 'vitest'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { input, setup } from './fixtures.mjs'

const resume = saved => ({ apiVersion: 'q4-workflow/v1', permitted: true, actor: 'operator',
  sourceKey: 'supplied:resume-2', resume: { workId: saved.workId, revisionId: saved.revisionId, digest: saved.digest } })

test('saved-revision resume carries compatible completed checks and appends a distinct attempt', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const first = await runFixConfirmation(input(), { ...dependencies, executor: async check => {
    if (check.id === 'regression-1') throw Object.assign(new Error('Interrupted'), { name: 'AbortError' })
    return execute(check)
  } })
  const saved = await dependencies.store.read(first.workId)
  const executed = []
  const second = await runFixConfirmation(resume({ ...saved, workId: first.workId }), { ...dependencies,
    executor: async check => { executed.push(check.id); return execute(check) } })
  expect(second).toMatchObject({ exitCode: 0, workId: first.workId, verdict: 'confirmed' })
  expect(second.attemptId).not.toBe(first.attemptId)
  expect(executed).toEqual(['regression-1', 'regression-2'])
  const current = await dependencies.store.read(first.workId)
  expect(current.snapshot.attempts).toHaveLength(2)
  expect(current.snapshot.attempts[0]).toMatchObject({ attemptId: first.attemptId, lifecycle: 'interrupted', verdict: null })
  expect(current.snapshot.attempts[1].resumedFrom).toMatchObject({ revisionId: first.revisionId, attemptId: first.attemptId })
  expect(current.history.slice(0, saved.history.length)).toEqual(saved.history)
})

test('three attempts and two root fixes remain one work and exact resume replay adds nothing', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const supplied = { ...input(), trackedFixes: ['owner/repo#11', 'owner/repo#12'],
    usage: { state: 'known', tokens: 42, provenance: 'manual-log' }, effort: { state: 'unknown', reason: 'Not recorded' } }
  const first = await runFixConfirmation(supplied, { ...dependencies, executor: async check => {
    if (check.id === 'regression-1') throw Object.assign(new Error('stop'), { name: 'AbortError' })
    return execute(check)
  } })
  const saved1 = await dependencies.store.read(first.workId)
  const secondInput = resume({ ...saved1, workId: first.workId })
  const second = await runFixConfirmation(secondInput, { ...dependencies, executor: async check => ({ ...await execute(check), status: 'fail' }) })
  expect(second.verdict).toBe('failed')
  const saved2 = await dependencies.store.read(first.workId)
  const thirdInput = { ...resume({ ...saved2, workId: first.workId }), sourceKey: 'supplied:resume-3', usage: { state: 'unknown', reason: 'Unmetered attempt' } }
  const third = await runFixConfirmation(thirdInput, dependencies)
  expect(third.verdict).toBe('confirmed')
  const before = await dependencies.store.read(first.workId)
  const replay = await runFixConfirmation(thirdInput, { ...dependencies, executor: () => { throw new Error('Replay executed') } })
  expect(replay).toMatchObject({ exitCode: 0, revisionId: third.revisionId, save: { replay: true } })
  expect(await dependencies.store.read(first.workId)).toEqual(before)
  expect(before.snapshot).toMatchObject({ workId: first.workId, jiraKey: 'TEST-1', trackedFixes: ['owner/repo#11', 'owner/repo#12'] })
  expect(before.snapshot.attempts.map(attempt => attempt.lifecycle)).toEqual(['interrupted', 'completed', 'completed'])
  expect(before.snapshot.attempts.map(attempt => attempt.verdict)).toEqual([null, 'failed', 'confirmed'])
  expect(before.snapshot.attempts[0].usage.tokens).toBe(42)
  expect(before.snapshot.attempts[1].usage.state).toBe('unknown')
  expect(before.snapshot.attempts[2].effort.state).toBe('unknown')
  const conflict = await runFixConfirmation({ ...thirdInput, usage: { state: 'known', tokens: 1 } }, dependencies)
  expect(conflict).toMatchObject({ exitCode: 3, error: 'SOURCE_CONFLICT', reconciliation: { required: true } })
})

test('blocked and rejected attempt resources remain raw and unknowns stay explicit on continuation', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const first = await runFixConfirmation({ ...input(), effort: { state: 'known', preparationMinutes: 7, provenance: 'manual-log' },
    usage: { state: 'unknown', reason: 'No meter receipt' } }, { ...dependencies,
    executor: async check => check.id === 'regression-1' ? { status: 'blocked', target: input().target,
      blocker: { known: true, reason: 'Missing prerequisite', source: 'supplied' } } : execute(check) })
  expect(first.verdict).toBe('blocked')
  const saved = await dependencies.store.read(first.workId)
  const rejected = await dependencies.store.append({ id: first.workId, kind: 'fc-work', expectedRevision: saved.revisionId,
    sourceKey: 'supplied:rejection-fixture', actor: 'reviewer', recordedAt: dependencies.clock(),
    payload: { ...saved.snapshot, review: { state: 'rejected', revisionId: saved.revisionId, reason: 'Need new prerequisite proof' } } })
  const second = await runFixConfirmation(resume({ ...rejected, workId: first.workId }), dependencies)
  expect(second).toMatchObject({ verdict: 'confirmed', review: { state: 'pending' } })
  const current = await dependencies.store.read(first.workId)
  expect(current.snapshot.attempts[0]).toMatchObject({ verdict: 'blocked', effort: { preparationMinutes: 7 }, usage: { state: 'unknown' } })
  expect(current.snapshot.attempts[1]).toMatchObject({ usage: { state: 'unknown' }, effort: { state: 'unknown' } })
  expect(current.history.find(record => record.revisionId === rejected.revisionId).snapshot.review.state).toBe('rejected')
})

test('resume card names the saved revision, remaining checks, lineage and new read coverage', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const first = await runFixConfirmation(input(), { ...dependencies, executor: async check => {
    if (check.id === 'regression-1') throw Object.assign(new Error('Stop'), { name: 'AbortError' })
    return execute(check)
  } })
  expect(first).toMatchObject({ outstandingChecks: ['regression-1', 'regression-2'], attemptCount: 1 })
  const saved = await dependencies.store.read(first.workId)
  const second = await runFixConfirmation(resume({ ...saved, workId: first.workId }), { ...dependencies,
    source: { read: async () => ({ receipt: { sourceId: 'current-read', status: 'denied', coverage: 'Source not accessible' } }) },
    executor: async () => { throw Object.assign(new Error('Stop again'), { name: 'AbortError' }) } })
  expect(second).toMatchObject({ outstandingChecks: ['regression-1', 'regression-2'], attemptCount: 2,
    resumedFrom: { revisionId: saved.revisionId }, sourceReceipt: { status: 'denied' } })
  expect(second.snapshotDigest).toBe(second.save.digest)
  expect(second.gaps).toContain('Source coverage: denied')
})
