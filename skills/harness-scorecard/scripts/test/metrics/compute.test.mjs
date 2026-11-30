import { describe, expect, it } from 'vitest'
import { rowPredicate, validateFilter } from '../../lib/metrics/filters.mjs'
import { sourceStatus } from '../../lib/metrics/sources.mjs'
import { breakdown, computeAll, computeOne } from '../../lib/metrics/compute.mjs'
import { traceOf } from '../../lib/metrics/trace.mjs'
import { applyInvariants, checkInvariants } from '../../lib/metrics/invariants.mjs'
import { defect, fix, tc as baseTc } from './fixtures.mjs'

// automation-review rows (the Grok metrics are removed, SPEC-verify-areview-cost D6).
const tc = (id, facts = {}, extra = {}) => baseTc(id, { origin: 'areview', ...facts }, extra)

const receipts = [
  { sourceId: 'areview-summary', status: 'failed', quarantined: [] },
  { sourceId: 'areview-summary', status: 'ok', quarantined: [] },
  { sourceId: 'areview-hand', status: 'ok', quarantined: [{ ref: 'x', reason: 'UNKNOWN_VERDICT' }] },
  { sourceId: 'qa-wdio-fix-jobs', status: 'ok', quarantined: [] },
]

describe('filters', () => {
  it('validateFilter accepts empty and rejects bad or inverted dates', () => {
    expect(validateFilter({})).toEqual({ ok: true, errors: [] })
    expect(validateFilter({ from: '2026-11-10', to: '2026-11-01' }).errors).toContain('FROM_AFTER_TO')
    expect(validateFilter({ from: '11/10' }).errors).toContain('INVALID_FROM')
  })
  it('rowPredicate filters by inclusive date range and exact dimensions', () => {
    const keep = rowPredicate({ from: '2026-11-01', to: '2026-11-01', view: 'LibraryHome' })
    expect(keep(tc('A'))).toBe(true)
    expect(keep({ ...tc('A'), date: '2026-11-02' })).toBe(false)
    expect(keep({ ...tc('A'), view: 'ReportEditor' })).toBe(false)
  })
})

describe('sourceStatus', () => {
  it('uses the latest receipt per source and counts its quarantine', () => {
    const map = sourceStatus(receipts)
    expect(map.get('areview-summary')).toEqual({ status: 'ok', quarantined: 0 })
    expect(map.get('areview-hand')).toEqual({ status: 'ok', quarantined: 1 })
    expect(map.has('jira')).toBe(false)
  })
})

describe('computeOne / computeAll', () => {
  const rows = [tc('A', { triage: 'possible-prod', hand: 'product' }), tc('B', { triage: 'script' }), fix('B', { bounced: true }), tc('C', { triage: 'not-assessed' })]

  it('filters units after the joins, so out-of-range evidence still proves in-range TCs', () => {
    const lateFix = [tc('B', { triage: 'script' }), fix('B', { bounced: true }, { date: '2026-12-01' })]
    const result = computeOne('areview.misclassified', lateFix, { receipts, filter: { to: '2026-11-30' } })
    expect(result).toMatchObject({ k: 1, n: 1 })
  })

  it('quarantine in a source the metric uses makes it partial', () => {
    expect(computeOne('areviewhand.conclusive', rows, { receipts })).toMatchObject({ state: 'partial', reasons: ['QUARANTINED:1'] })
  })

  it('computeAll returns one result per catalog id; uncollected sources are errors, not zeros', () => {
    const { results } = computeAll(rows, { receipts, asOf: '2026-11-14' })
    expect(results.find((r) => r.metricId === 'areview.coverage')).toMatchObject({ state: 'ok', k: 2, n: 3 })
    expect(results.find((r) => r.metricId === 'defect.precision')).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:jira', value: null })
    expect(results).toHaveLength(137) // 43 Stage 1 (verify.not-testable, SPEC defect-verify-verdicts V1.5; 18 automation-review, with the three task-metric ones and the TC frequency view; on-schedule removed, D4; Grok removed, D6; 4 qa-test-explore outcomes, X7b) + 3 Stage 3 escapes + 54 cost/time (9 skills × 6) + 10 function totals (Feature delivery has none) + 4 turnarounds + 1 run duration + 8 formal + 14 Feature delivery (T3: rework.count, R1; T4: rework.time, rework.by-fixer, moss.wasted; T5: moss.close-reason; T6: regression.after-delivery, customer.by-feature; T7: attribution.checked)
  })
})

describe('breakdown and trace', () => {
  const rows = [
    tc('A', { triage: 'script' }, { view: 'LibraryHome' }),
    tc('B', { triage: 'not-assessed' }, { view: 'LibraryHome' }),
    tc('C', { triage: 'script' }, { view: 'ReportEditor' }),
  ]
  it('breakdown recomputes the metric per dimension value, largest first', () => {
    const groups = breakdown('areview.coverage', rows, { receipts, dim: 'view' })
    expect(groups.map((g) => [g.key, g.result.k, g.result.n])).toEqual([['LibraryHome', 1, 2], ['ReportEditor', 1, 1]])
  })
  it('a model breakdown marks groups with fewer than 5 settled runs tooFew; null models are their own group', () => {
    const byModel = [
      ...['A', 'B', 'C', 'D', 'E'].map((id) => tc(id, { triage: 'script' }, { model: 'opus' })),
      tc('F', { triage: 'script' }, { model: 'mixed' }), tc('G', { triage: 'not-assessed' }),
    ]
    const groups = breakdown('areview.coverage', byModel, { receipts, dim: 'model' })
    expect(groups.map((g) => [g.key, g.result.n, g.tooFew])).toEqual([['opus', 5, false], ['—', 1, true], ['mixed', 1, true]])
  })
  it('only a model breakdown carries tooFew', () => {
    expect(breakdown('areview.coverage', rows, { receipts, dim: 'view' })[0].tooFew).toBeUndefined()
  })
  it('trace lists exactly the rows behind k, n and pending, with their sources', () => {
    const result = computeOne('areview.coverage', rows, { receipts, includeUnits: true })
    const trace = traceOf(result)
    expect(trace.hits.map((t) => t.rowId)).toEqual([rows[0].id, rows[2].id])
    expect(trace.misses.map((t) => t.rowId)).toEqual([rows[1].id])
    expect(trace.pending).toEqual([])
    expect(trace.hits[0].source).toEqual(rows[0].source)
  })
})

describe('invariants', () => {
  it('flags k > n, inconsistent pending, an inconsistent fix episode and a receipt count mismatch', () => {
    const bad = [{ metricId: 'x', kind: 'rate', state: 'ok', k: 3, n: 2, pending: 0, unitCount: 2 }]
    expect(checkInvariants({ results: bad, rows: [], receipts: [] }).map((v) => v.name)).toEqual(['rate-consistency'])
    const funnel = [fix('A', { origin: 'direct', step: 'pr', outcome: 'green' }, { id: 'fix:direct:A' }), fix('B', { origin: 'direct', step: 'merged', outcome: 'green' }, { id: 'fix:direct:B' })]
    expect(checkInvariants({ results: [], rows: funnel, receipts: [] })).toEqual([
      expect.objectContaining({ name: 'fix-funnel-consistency', rowIds: ['fix:direct:A'] }),
    ])
    const counted = [{ sourceId: 'jira', status: 'ok', itemsRead: 19, itemsExpected: 20, quarantined: [] }]
    expect(checkInvariants({ results: [], rows: [], receipts: counted }).map((v) => v.name)).toEqual(['receipt-count-parity'])
  })
  it('applyInvariants turns affected results into errors named after the invariant', () => {
    const results = [{ metricId: 'defect.precision', state: 'ok', value: 0.5 }, { metricId: 'areview.coverage', state: 'ok', value: 1 }]
    const out = applyInvariants(results, [{ name: 'receipt-count-parity', metricIds: ['defect.precision'] }])
    expect(out[0]).toMatchObject({ state: 'error', reason: 'INVARIANT:receipt-count-parity', value: null })
    expect(out[1]).toEqual(results[1])
  })
})
