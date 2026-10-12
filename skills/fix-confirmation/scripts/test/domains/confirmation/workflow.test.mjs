import { expect, test } from 'vitest'
import { runFixConfirmation } from '../../../lib/domains/confirmation/workflow.mjs'
import { input, setup, target } from './fixtures.mjs'

test('one invocation saves intake before checks and closes all required exact-target passes pending review', async () => {
  const dependencies = setup()
  const originalExecutor = dependencies.executor
  const result = await runFixConfirmation(input(), { ...dependencies, executor: async (check, context) => {
    const saved = await dependencies.store.read(context.workId)
    expect(saved.snapshot.lifecycle).toBe('running')
    expect(saved.snapshot.outstandingChecks).toContain(check.id)
    return originalExecutor(check)
  } })
  expect(result).toMatchObject({ exitCode: 0, lifecycle: 'completed', verdict: 'confirmed',
    review: { state: 'pending' }, save: { status: 'saved', verified: true } })
  const saved = await dependencies.store.read(result.workId)
  expect(saved.snapshot.observations).toHaveLength(3)
  expect(saved.history).toHaveLength(5)
  expect(saved.digest).toBe(result.save.digest)
  expect(saved.snapshot.effort.state).toBe('unknown')
})

test.each([
  ['Built and Done without observations', { checks: [], delivery: 'Built', jiraStatus: 'Done' }, null, 'inconclusive'],
  ['missing symptom', { symptom: null }, null, 'inconclusive'],
  ['missing target', { target: null }, null, 'inconclusive'],
  ['relevant failure wins over blocked regression', {}, ['fail', 'blocked', 'pass'], 'failed'],
  ['known prerequisite prevents completion', {}, ['pass', 'blocked', 'pass'], 'blocked'],
  ['partial passes', {}, ['pass', 'not-run', 'pass'], 'inconclusive'],
  ['unknown blocker', {}, ['pass', 'blocked-unknown', 'pass'], 'inconclusive'],
  ['material conflict', { materialConflicts: ['Contradictory artifact source'] }, null, 'inconclusive'],
  ['inaccessible evidence', {}, ['inaccessible', 'pass', 'pass'], 'inconclusive'],
  ['hash mismatch', {}, ['bad-hash', 'pass', 'pass'], 'inconclusive'],
  ['wrong target', {}, ['wrong-target', 'pass', 'pass'], 'inconclusive'],
])('%s cannot invent confirmation', async (_name, change, statuses, verdict) => {
  const dependencies = setup()
  const execute = dependencies.executor
  const result = await runFixConfirmation({ ...input(), ...change }, { ...dependencies,
    executor: async check => {
      const index = input().checks.findIndex(item => item.id === check.id)
      const status = statuses?.[index] ?? 'pass'
      const observation = await execute(check)
      if (status === 'inaccessible') return { ...observation, evidence: [{ inaccessible: true }] }
      if (status === 'bad-hash') return { ...observation, evidence: [{ ...observation.evidence[0], sha256: 'bad' }] }
      if (status === 'wrong-target') return { ...observation, target: { ...target, artifact: 'other' } }
      if (status === 'blocked-unknown') return { status: 'blocked', target, blocker: null }
      return { ...observation, status, ...(status === 'blocked' ? { blocker: { known: true, reason: 'Account unavailable', source: 'executor' } } : {}) }
    } })
  expect(result).toMatchObject({ exitCode: 0, lifecycle: 'completed', verdict, review: { state: 'pending' } })
  expect((await dependencies.store.read(result.workId)).snapshot.verdict).toBe(verdict)
})

test('interruption retains earlier observation and outstanding checks without a terminal verdict', async () => {
  const dependencies = setup(), execute = dependencies.executor
  const result = await runFixConfirmation(input(), { ...dependencies, executor: async check => {
    if (check.id === 'regression-1') throw Object.assign(new Error('Interrupted'), { name: 'AbortError' })
    return execute(check)
  } })
  expect(result).toMatchObject({ exitCode: 3, lifecycle: 'interrupted', verdict: null, save: { status: 'saved' } })
  const saved = await dependencies.store.read(result.workId)
  expect(saved.snapshot.observations).toHaveLength(1)
  expect(saved.snapshot.outstandingChecks).toEqual(['regression-1', 'regression-2'])
})
