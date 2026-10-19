import { afterEach, expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { failedTestCases, failedTestUnionCases, falseFix, gateCases, rerunGateCases, tenStartCohort, usage } from './fixtures/track-a.mjs'

const COHORT = { start: '2026-10-01T00:00:00+08:00', end: '2027-01-01T00:00:00+08:00' }
const spaces = []
afterEach(() => spaces.splice(0).forEach(space => space.cleanup()))
async function recorded(events) {
  const space = workspace(); spaces.push(space)
  for (const [index, item] of events.entries()) {
    const path = join(space.root, `event-${index}.json`); writeFileSync(path, JSON.stringify(item))
    expect((await runQaProgressCli(['record', '--input', path, '--fixture-root', space.store])).exitCode).toBe(0)
  }
  return (await space.status({ views: ['track-a'], cohort: COHORT, asOf: '2026-10-16T00:00:00+08:00' }))['track-a']
}
const taskOf = (view, key) => view.tasks.find(item => item.taskKey === key)

test('AC16 ten recorded starts with 6 V, 2 U and 2 P report S10 and 60%, with the blocked subtotal and capture bound', async () => {
  const view = await recorded(tenStartCohort)
  expect(view.outcomes).toMatchObject({ S: 10, V: 6, U: 2, P: 2, pending: { blocked: 1, unknown: 1 },
    verifiedShare: { state: 'available', value: 0.6 }, startCapture: 'results-among-recorded-tasks' })
  expect(view.card).toContain('S 10 · V 6 · U 2 · P 2 · V/S 60%')
})

test('R-T11-02 a 3/3 clean rerun batch with passing siblings on the latest candidate qualifies', async () => {
  const view = await recorded(tenStartCohort)
  expect(taskOf(view, 'V1')).toMatchObject({ disposition: 'V', gate: { qualified: true, candidateRevision: 'V1-c1', rerun: 'qualified',
    batch: { clean: 3, runs: 3, siblings: 'pass', receiptRef: 'rerun:V1:batch-1' }, verifiedAt: '2026-10-15T10:00:00+08:00' } })
})

test('R-T11-02 2/3 is flaky, a retry or visible failure is not clean, fewer is failed and a sibling failure blocks', async () => {
  const view = await recorded(rerunGateCases)
  expect(taskOf(view, 'Flaky')).toMatchObject({ disposition: 'P', pendingReason: 'flaky',
    gate: { qualified: false, rerun: 'flaky', batch: { clean: 2, runs: 3 }, reason: 'flaky-2-of-3' } })
  expect(taskOf(view, 'Retried')).toMatchObject({ disposition: 'P', gate: { rerun: 'flaky', batch: { clean: 2 }, reason: 'flaky-2-of-3' } })
  expect(taskOf(view, 'VisibleFailure')).toMatchObject({ disposition: 'P', gate: { rerun: 'flaky', reason: 'flaky-2-of-3' } })
  expect(taskOf(view, 'Failed')).toMatchObject({ disposition: 'P', pendingReason: 'rerun-failed',
    gate: { rerun: 'failed', batch: { clean: 1 }, reason: 'fewer-than-2-of-3-clean' } })
  expect(taskOf(view, 'SiblingBroken')).toMatchObject({ disposition: 'P', gate: { qualified: false, rerun: 'qualified',
    batch: { clean: 3, siblings: 'fail' }, reason: 'sibling-tests-failed' } })
  expect(view.outcomes).toMatchObject({ V: 0, P: 8, pending: { blocked: 0, flaky: 3, rerunFailed: 1, noFailedTest: 0, unknown: 4 } })
  expect(view.card).toContain('pending: blocked 0, flaky 3, rerun failed 1, no failed test 0, unknown 4')
})

test('R-T11-02 the stale candidate rule holds and the removed two-local-run pairing no longer qualifies', async () => {
  const view = await recorded(rerunGateCases)
  expect(taskOf(view, 'Stale')).toMatchObject({ disposition: 'P', gate: { candidateRevision: 'Stale-c2', rerun: 'none',
    reason: 'no-rerun-batch-on-current-candidate' } })
  expect(taskOf(view, 'TwoLocalRuns')).toMatchObject({ disposition: 'P', gate: { rerun: 'none', reason: 'no-rerun-batch' } })
})

test('R-T11-02 N2 a clean batch that does not run the obligation failed test stays pending', async () => {
  const view = await recorded(rerunGateCases)
  expect(taskOf(view, 'WrongTests')).toMatchObject({ disposition: 'P', pendingReason: 'unknown',
    gate: { qualified: false, rerun: 'qualified', batch: { clean: 3, siblings: 'pass' }, reason: 'rerun-batch-does-not-cover-failed-test' } })
  expect(taskOf(view, 'Flaky').gate.reason).toBe('flaky-2-of-3')
})

test('R-T11-02 N7 a missing or misspelled failed test never qualifies, and a failedTcs list must be fully rerun', async () => {
  const view = await recorded(failedTestCases)
  for (const key of ['NoFailedTest', 'MisspelledFailedTest']) {
    expect(taskOf(view, key)).toMatchObject({ disposition: 'P', pendingReason: 'obligation-has-no-failed-test',
      gate: { qualified: false, rerun: 'qualified', reason: 'obligation-has-no-failed-test' } })
  }
  expect(taskOf(view, 'AllListed')).toMatchObject({ disposition: 'V', gate: { qualified: true } })
  expect(taskOf(view, 'OneListedMissing')).toMatchObject({ disposition: 'P',
    gate: { qualified: false, reason: 'rerun-batch-does-not-cover-failed-test' } })
  expect(view.outcomes.pending).toMatchObject({ noFailedTest: 2, unknown: 1 })
  expect(view.card).toContain('no failed test 2')
})

test('R-T11-02 M4 failedTc and failedTcs both count: a batch must rerun their union, and a legacy null names no test', async () => {
  const view = await recorded(failedTestUnionCases)
  expect(taskOf(view, 'DisagreeOneRerun')).toMatchObject({ disposition: 'P',
    gate: { qualified: false, reason: 'rerun-batch-does-not-cover-failed-test' } })
  expect(taskOf(view, 'DisagreeBothRerun')).toMatchObject({ disposition: 'V', gate: { qualified: true } })
  expect(taskOf(view, 'LegacyNullFailedTest')).toMatchObject({ disposition: 'P', pendingReason: 'obligation-has-no-failed-test',
    gate: { qualified: false, reason: 'obligation-has-no-failed-test' } })
})

test('AC13/AC14 an unresolved exception and status-only premerge still stay pending after a 3/3 batch', async () => {
  const view = await recorded(gateCases)
  expect(taskOf(view, 'Exception')).toMatchObject({ disposition: 'P', gate: { rerun: 'qualified', reason: 'unresolved-semantic-exception' } })
  expect(taskOf(view, 'Shared')).toMatchObject({ disposition: 'P', gate: { rerun: 'qualified', premerge: 'insufficient',
    reason: 'shared-change-needs-associated-premerge-pass' } })
  expect(view.effects).toEqual({ ci: 0, repairs: 0 })
})

test('AC15 a reviewed weakened assertion records one false fix, keeps the prior claim and corrects the current disposition', async () => {
  const view = await recorded(falseFix)
  expect(taskOf(view, 'FalseFix')).toMatchObject({ disposition: 'P', priorClaims: [{ disposition: 'V', candidateRevision: 'FalseFix-c1' }],
    falseFix: { confirmed: true, findings: ['weakened-assertion'] } })
  expect(view.falseFixes).toMatchObject({ confirmedTasks: 1, everVerified: 1, ignored: [{ finding: 'suspicion', reason: 'not-confirming' }] })
})

test('AC17/AC18/AC19 shared usage counts once, cumulative reports deduplicate, tool calls are not turns and cost stays a subtotal', async () => {
  const view = await recorded([...tenStartCohort, ...usage])
  expect(view.resources.totals).toMatchObject({ 'input-tokens': { amount: 10, status: 'reported' },
    'output-tokens': { amount: 70, status: 'reported' }, 'tool-calls': { amount: 9 }, turns: { amount: 3 } })
  expect(view.resources.humanMinutes).toEqual({ state: 'unknown' })
  expect(view.resources.costPerVerified).toEqual({ state: 'unavailable', reason: 'prices-or-coverage-incomplete' })
  expect(taskOf(view, 'V1').attempts).toEqual({ count: 1, bound: 'exact' })
  expect(taskOf(view, 'U1').attempts).toEqual({ count: 1, bound: 'at-least' })
  expect(view.firstAttemptRate).toEqual({ state: 'unavailable', reason: 'incomplete-attempt-history' })
})
