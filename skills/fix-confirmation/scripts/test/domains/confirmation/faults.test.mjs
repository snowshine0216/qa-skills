import { expect, test } from 'vitest'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { input, setup, target } from './fixtures.mjs'

const resume = (saved, sourceKey = 'supplied:recovered') => ({ apiVersion: 'q4-workflow/v1', actor: 'operator', permitted: true,
  sourceKey, resume: { workId: saved.id, revisionId: saved.revisionId, digest: saved.digest } })

test.each(['before-intake', 'after-intake', 'before-check-save', 'after-check-save', 'before-closeout', 'after-closeout'])(
  '%s store fault retains verified checkpoints and recoverable observations', async boundary => {
    const dependencies = setup(), store = dependencies.store
    const match = request => boundary.includes('intake') ? request.sourceKey.endsWith(':intake') :
      boundary.includes('check') ? request.sourceKey.endsWith(':check/repro') : request.sourceKey.endsWith(':closeout')
    const failed = await runFixConfirmation(input(), { ...dependencies, store: { ...store, append: async request => {
      if (!match(request)) return store.append(request)
      if (boundary.startsWith('before')) throw new Error('Injected write failure')
      await store.append(request)
      throw new Error('Injected failure after verified commit')
    } } })
    expect(failed.exitCode).toBe(3)
    const saved = await store.read(failed.workId)
    if (boundary === 'before-intake') {
      expect(saved).toBeNull()
      expect(failed).toMatchObject({ save: { status: 'unsaved' }, export: { snapshot: { outstandingChecks: ['repro', 'regression-1', 'regression-2'] } } })
      return
    }
    const expectedCount = boundary.includes('intake') || boundary === 'before-check-save' ? 0 : boundary === 'after-check-save' ? 1 : 3
    expect(saved.snapshot.observations).toHaveLength(expectedCount)
    expect(saved.snapshot.verdict).toBe(boundary === 'after-closeout' ? 'confirmed' : null)
    expect(failed.checkpoint.revisionId).toBe(saved.revisionId)
    expect(failed.checkpoint.outstandingChecks).toEqual(saved.snapshot.outstandingChecks)
    const resumed = await runFixConfirmation(resume(saved), dependencies)
    expect(resumed).toMatchObject({ exitCode: 0, workId: failed.workId, verdict: 'confirmed' })
    const current = await store.read(failed.workId)
    expect(current.history.slice(0, saved.history.length)).toEqual(saved.history)
    expect(current.snapshot.attempts[0].lifecycle).toBe(boundary === 'after-closeout' ? 'completed' : 'interrupted')
  })

test('stale revision and wrong snapshot digest reconcile before source read or execution', async () => {
  const dependencies = setup()
  const first = await runFixConfirmation(input(), dependencies)
  const saved = await dependencies.store.read(first.workId)
  for (const changes of [{ revisionId: 'revision-obsolete' }, { digest: 'incorrect-digest' }]) {
    const request = resume(saved)
    const result = await runFixConfirmation({ ...request, resume: { ...request.resume, ...changes } }, { ...dependencies,
      source: { read: () => { throw new Error('Should not read stale request') } },
      executor: () => { throw new Error('Should not execute stale request') } })
    expect(result).toMatchObject({ exitCode: 3, error: 'STALE_REVISION', reconciliation: { required: true,
      currentRevision: saved.revisionId, currentDigest: saved.digest } })
    expect(await dependencies.store.read(first.workId)).toEqual(saved)
  }
})

test('concurrent source-phase revision change cannot overwrite a newer checkpoint', async () => {
  const dependencies = setup()
  const first = await runFixConfirmation(input(), dependencies)
  const saved = await dependencies.store.read(first.workId)
  let concurrent
  const result = await runFixConfirmation(resume(saved), { ...dependencies, source: { read: async () => {
    concurrent = await dependencies.store.append({ id: first.workId, kind: 'fc-work', expectedRevision: saved.revisionId,
      sourceKey: 'supplied:concurrent-correction', payload: { ...saved.snapshot, gaps: ['New sourced limitation'] },
      actor: 'other-authorized-actor', recordedAt: dependencies.clock() })
    return { receipt: { sourceId: 'reread', status: 'partial', coverage: 'Supplied fields' } }
  } }, executor: () => { throw new Error('Must not execute after stale intake save') } })
  expect(result).toMatchObject({ exitCode: 3, error: 'STALE_REVISION', reconciliation: { required: true, currentRevision: concurrent.revisionId } })
  expect((await dependencies.store.read(first.workId)).revisionId).toBe(concurrent.revisionId)
})

test('before and after executor crashes preserve the last durable check and no terminal verdict', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const first = await runFixConfirmation(input(), { ...dependencies, executor: async check => {
    if (check.id === 'regression-1') throw new Error('Executor process unavailable')
    return execute(check)
  } })
  expect(first).toMatchObject({ exitCode: 3, verdict: null })
  const saved = await dependencies.store.read(first.workId)
  expect(saved.snapshot).toMatchObject({ lifecycle: 'running', verdict: null, outstandingChecks: ['regression-1', 'regression-2'] })
  const resumed = await runFixConfirmation(resume(saved), { ...dependencies, executor: async () => ({ status: 'blocked', target,
    blocker: { known: true, reason: 'Prerequisite unavailable', source: 'supplied executor' } }) })
  expect(resumed.verdict).toBe('blocked')
  const current = await dependencies.store.read(first.workId)
  expect(current.snapshot.attempts[0]).toMatchObject({ lifecycle: 'interrupted', verdict: null })
  expect(current.snapshot.attempts[1].observations).toHaveLength(3)
})

test('resume contract rejects hidden identity/scope replacement and manufactured history', async () => {
  const dependencies = setup(), first = await runFixConfirmation(input(), dependencies)
  const saved = await dependencies.store.read(first.workId), request = resume(saved)
  for (const fields of [{ target: { ...target, artifact: 'silently-changed' } }, { workId: 'other-work' },
    { attempts: [{ attemptId: 'invented-attempt' }] }, { changes: { attempts: [] } },
    { changes: { checks: 'invalid-checks' } }, { changes: { scope: 42 } }]) {
    expect(await runFixConfirmation({ ...request, ...fields }, dependencies)).toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
  }
  expect(await dependencies.store.read(first.workId)).toEqual(saved)
  expect(await runFixConfirmation({ ...input(), attempts: [{ lifecycle: 'completed', verdict: 'confirmed' }] }, setup()))
    .toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
})

test('check identities named like lifecycle steps do not collide with checkpoint source keys', async () => {
  const dependencies = setup()
  const supplied = { ...input(), checks: input().checks.map((check, index) => ({ ...check, id: ['intake', 'closeout', 'interrupted'][index] })) }
  const result = await runFixConfirmation(supplied, dependencies)
  expect(result).toMatchObject({ exitCode: 0, verdict: 'confirmed' })
  expect((await dependencies.store.read(result.workId)).snapshot.observations.map(item => item.checkId)).toEqual(['intake', 'closeout', 'interrupted'])
})
