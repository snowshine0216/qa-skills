// A pending New feature test unit with no card, no date and no event is stuck (SPEC-no-silent-pending §3).
import { describe, expect, it } from 'vitest'
import { STUCK_METRICS, stuckUnits } from '../../lib/metrics/stuck.mjs'
import { reviewQueue } from '../../lib/queue/reviewQueue.mjs'
import { allSources } from './fixtures.mjs'

const source = { kind: 'qa-test-run', ref: 't', hash: null, readAt: '2026-11-20T00:00:00Z' }
const finding = (issueId, date, facts = {}) => ({
  id: `run-finding:BCIN-6386:r1:${issueId}`, lane: 'run-finding', date, project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCIN-6386', run: 'r1', findingId: issueId, issueId, title: issueId, issueKind: 'confirmed',
    verdict: null, jiraKey: null, jiraKeySource: null, filing: null, runState: 'finished', inProgress: false, ...facts },
  corrections: [], verdictOverride: null,
})
const options = (asOf) => ({ asOf, receipts: [], sources: allSources('qa-test-run', 'qa-test-plan', 'jira') })
const run = (rows, asOf, queue = reviewQueue(rows, { asOf })) => stuckUnits(rows, { ...options(asOf), queueRowIds: new Set(queue.map((i) => i.rowId)) })

describe('stuckUnits', () => {
  it('covers the New feature test rates', () => {
    expect(STUCK_METRICS).toEqual(['plan.approved', 'plan.coverage.precision', 'run.detection.precision', 'run.detection.recall-observed'])
  })

  it('a unit whose card is due and in the queue, or not due yet, is not stuck', () => {
    expect(run([finding('I-01', '2026-11-10'), finding('I-02', '2026-11-18')], '2026-11-20')).toEqual([])
  })

  it('a unit whose card is due but missing from the queue is stuck', () => {
    expect(run([finding('I-01', '2026-11-10')], '2026-11-20', [])).toEqual([{
      metricId: 'run.detection.precision', rowId: 'run-finding:BCIN-6386:r1:I-01', code: 'pending-no-key', why: 'card-missing', due: '2026-11-17',
      text: 'no Jira key and no filing decision · asked in Needs your input from 2026-11-17 ("Which Jira defect is this?")',
    }])
  })

  it('an open plan is stuck 14 days after its date; a recent one is not', () => {
    const p = (folder, date) => ({ id: `plan-scenario:${folder}:plan`, lane: 'plan-scenario', date, project: 'BCIN', view: null, job: null, model: null, source,
      facts: { kind: 'plan', key: folder, folder, status: 'active', statusRaw: 'skeleton' }, corrections: [], verdictOverride: null })
    const c = (folder, date) => ({ ...p(folder, date), id: `plan-scenario:${folder}:scenario:TC-01`, facts: { kind: 'scenario', key: folder, folder, caseId: 'TC-01', inDraft: true, inApproved: null, planApproved: false } })
    const out = run([p('BCIN-2', '2026-10-01'), c('BCIN-2', '2026-10-01'), p('BCIN-3', '2026-11-15'), c('BCIN-3', '2026-11-15')], '2026-11-20')
    expect(out.map((s) => [s.metricId, s.rowId, s.why, s.due])).toEqual([
      ['plan.approved', 'plan-scenario:BCIN-2:plan', 'stale', '2026-10-15'],
      ['plan.coverage.precision', 'plan-scenario:BCIN-2:scenario:TC-01', 'stale', '2026-10-15'],
    ])
  })

  it('a pending code with no known route is stuck', () => {
    const odd = { id: 'run-finding:x', facts: {} }
    expect(stuckUnits([], { ...options('2026-11-20'), queueRowIds: new Set(), extraUnits: [{ metricId: 'm', unit: { row: odd, hit: null, reason: { code: 'mystery', text: 't' } } }] }))
      .toEqual([{ metricId: 'm', rowId: 'run-finding:x', code: 'mystery', why: 'no-route', due: null, text: 't' }])
  })
})
