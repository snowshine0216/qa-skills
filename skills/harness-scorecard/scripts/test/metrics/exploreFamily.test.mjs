// explore.candidates, explore.bombadil-only, explore.replay-rate and explore.live-minutes (qa-test-explore X7b). Pure.
// They read the qa-test-explore explore_run task-metric rows only (the `taskmetrics` source), from the record context.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { receipt, tm } from './taskMetricFixtures.mjs'

const explore = (runId, context, facts = {}) => tm(`explore_run:${runId}`, {
  skill: 'qa-test-explore', type: 'explore_run', runId, roundId: `BCIN-1234@explore-${runId}`, pipeline: 'unknown', jiraKey: 'BCIN-1234',
  agentVerdict: 'ok', context: { jira_key: 'BCIN-1234', replays: 0, candidates: 0, bombadil_only: null, triaged: null, live_minutes: 0, ...context }, ...facts,
})
const rows = [
  explore('R1', { replays: 2, candidates: 1, bombadil_only: 1, triaged: 3, live_minutes: 55.4 }),
  explore('R2', { replays: 3, candidates: 2, bombadil_only: null, live_minutes: 20 }),
  tm('other', { skill: 'qa-test-plan', type: 'plan_round', context: { replays: 9, candidates: 9, bombadil_only: 9, live_minutes: 9 } }),
]
const run = (id, list, extra = {}) => computeOne(id, list, { receipts: [receipt('taskmetrics')], asOf: '2026-11-30', ...extra })

describe('explore.candidates', () => {
  it('counts the CONFIRMED (auto-reduced) candidates of every explore_run record in scope', () => {
    expect(run('explore.candidates', rows)).toMatchObject({ kind: 'count', state: 'ok', count: 3 })
  })

  it('a record with no candidate is a real 0; no record at all is NO_TASK_METRICS, never 0', () => {
    expect(run('explore.candidates', [explore('R3', {})])).toMatchObject({ state: 'ok', count: 0 })
    expect(run('explore.candidates', [])).toMatchObject({ state: 'unavailable', reason: 'NO_TASK_METRICS', count: null })
  })
})

describe('explore.replay-rate', () => {
  it('confirmed replays ÷ gated replays, with one unit per replay', () => {
    const r = run('explore.replay-rate', rows, { includeUnits: true })
    expect(r).toMatchObject({ kind: 'rate', state: 'ok', k: 3, n: 5, value: 0.6 })
    expect(r.ci).not.toBeNull()
    expect(r.units.filter((u) => u.hit)).toHaveLength(3)
    expect(r.units[0].reason.text).toMatch(/explore run R1/)
  })

  it('is unavailable when no replay was gated', () => {
    expect(run('explore.replay-rate', [explore('R3', {})])).toMatchObject({ state: 'unavailable', value: null })
  })
})

describe('explore.bombadil-only', () => {
  it('sums the Bombadil-only findings the owner triaged real; an untriaged run lowers coverage', () => {
    expect(run('explore.bombadil-only', rows)).toMatchObject({ kind: 'total', value: 1, k: 1, n: 2, state: 'partial', reasons: ['TRIAGE_COVERAGE:1/2'] })
  })

  it('is unavailable (NOT_TRIAGED) when no run in scope was triaged, never 0', () => {
    expect(run('explore.bombadil-only', [explore('R3', {})])).toMatchObject({ state: 'unavailable', reason: 'NOT_TRIAGED', value: null })
  })
})

describe('explore.live-minutes', () => {
  it('sums the live Bombadil minutes of the explore runs', () => {
    expect(run('explore.live-minutes', rows)).toMatchObject({ kind: 'total', value: 75.4, k: 2, n: 2, state: 'ok' })
  })
})

describe('every explore metric', () => {
  const IDS = ['explore.candidates', 'explore.bombadil-only', 'explore.replay-rate', 'explore.live-minutes']

  it('is SOURCE_NOT_COLLECTED:taskmetrics until a collect read the source', () => {
    IDS.forEach((id) => expect(computeOne(id, rows, { receipts: [], asOf: '2026-11-30' })).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:taskmetrics' }))
  })

  it('follows the page filter on the record row', () => {
    const later = explore('R9', { replays: 1, candidates: 1, live_minutes: 5 }, { date: '2026-12-02' })
    IDS.forEach((id) => expect(run(id, [later], { filter: { to: '2026-11-30' } })).toMatchObject({ state: 'unavailable' }))
  })
})
