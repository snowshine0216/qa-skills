import { afterEach, expect, test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runQaProgressCli } from '../../lib/core/cli.mjs'
import { workspace } from '../collection/fixtures/workspace.mjs'
import { falseFix, gateCases, tenStartCohort, usage } from './fixtures/track-a.mjs'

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

test('AC13/AC14 one or retry-dependent pass, a stale candidate, an unresolved exception and status-only premerge stay pending', async () => {
  const view = await recorded(gateCases)
  expect(taskOf(view, 'Retried')).toMatchObject({ disposition: 'P', gate: { local: 'partial', reason: 'retry-dependent-or-single-pass' } })
  expect(taskOf(view, 'Stale')).toMatchObject({ disposition: 'P', gate: { local: 'partial', reason: 'no-clean-runs-on-current-candidate' } })
  expect(taskOf(view, 'Exception')).toMatchObject({ disposition: 'P', gate: { reason: 'unresolved-semantic-exception' } })
  expect(taskOf(view, 'Shared')).toMatchObject({ disposition: 'P', gate: { local: 'qualified', premerge: 'insufficient',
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
