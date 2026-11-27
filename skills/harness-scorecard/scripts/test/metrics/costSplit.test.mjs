// The skill row and the function Spend agree (Fix-E; T37: qa-test-plan is adopted, so both read its
// plan_round records): a skill's spend and AI time are its records' totals, and they equal New feature test's
// cost.total and time.active-total. Pure: real ledger-shaped rows in, metric results out.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { COST_SOURCES } from './costFixtures.mjs'
import { attempt, step, tm } from './taskMetricFixtures.mjs'

const source = { kind: 'test', ref: 'test', hash: null, readAt: '2026-11-21T00:00:00Z' }
const receipts = [...COST_SOURCES.keys(), 'jira'].map((sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-21T00:00:00Z', finishedAt: '2026-11-21T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const run = (id, rows) => computeOne(id, rows, { receipts, asOf: '2026-11-30' })

const verify = (key) => ({ id: `plan-scenario:${key}:plan`, lane: 'plan-scenario', date: '2026-11-21', project: 'BCIN', view: null, job: null, model: null, source, facts: { kind: 'plan', status: 'approved', key }, corrections: [], verdictOverride: null })
// A plan_round record of one round: its cost and its AI seconds (its step's ai_seconds; the attempt's elapsed is the wall time).
const round = (folder, usd, seconds) => tm(`plan_round:${folder}:r1`, {
  skill: 'qa-test-plan', type: 'plan_round', runId: folder, view: null, job: null, pipeline: null, agentVerdict: null, date: '2026-11-21',
  attempts: [attempt(1, 'session', usd, seconds)], steps: [step('sources', { ai: seconds })],
})

const rows = [verify('BCIN-1'), verify('BCIN-2'), round('BCIN-1', 30, 3), round('BCIN-2', 18.52, 2)]

describe('qa-test-plan: the skill row and the Spend agree', () => {
  it('spend is the records\' totals; it equals cost.total:new-feature-test', () => {
    const perRun = run('cost.per-run:plan', rows)
    expect(perRun).toMatchObject({ state: 'ok', runs: 2 })
    expect(perRun.spendUsd).toBeCloseTo(48.52)
    expect(run('cost.per-success:plan', rows).spendUsd).toBeCloseTo(run('cost.total:new-feature-test', rows).value)
  })

  it('AI time follows the records too; it equals time.active-total:new-feature-test', () => {
    expect(run('time.active-per-run:plan', rows)).toMatchObject({ activeMs: 5000, value: 2500 })
    expect(run('time.active-total:new-feature-test', rows).value).toBe(5000)
  })

  it('a record with no step tokens → TOKENS_NOT_REPORTED: tokens.per-success is never a number', () => {
    expect(run('tokens.per-success:plan', rows)).toMatchObject({ state: 'unavailable', reason: 'TOKENS_NOT_REPORTED', value: null })
  })
})

describe('one record, one run', () => {
  it('spend is the record total', () => {
    expect(run('cost.per-run:plan', [verify('BCIN-3'), round('BCIN-3', 7, 1)])).toMatchObject({ state: 'ok', spendUsd: 7, runs: 1 })
  })
})
