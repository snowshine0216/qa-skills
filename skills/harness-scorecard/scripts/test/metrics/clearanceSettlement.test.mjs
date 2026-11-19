// Clearance as a review.* / areview.* settlement source (SPEC-scorecard-areview §2, T20): a
// test-changed-only clearance on the call, observed on or after it, settles a POSSIBLE PROD call as a
// false prod call, beside "a script fix stayed green 14 days" in the order. Other attributions never
// settle. Hand verdicts settle within their own origin, areview ones like Grok ones (7-day match,
// inherited sibling verdicts flagged in the trace). Pure.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS } from '../../lib/metrics/pipeline.mjs'
import { traceOf } from '../../lib/metrics/trace.mjs'
import { allSources, fix, GROK_SOURCES, tc } from './fixtures.mjs'
import { ar, clearanceRow } from './clearanceFixtures.mjs'

const AREVIEW_SOURCES = ['areview-summary', 'areview-hand', 'areview-outcomes']
const ctx = { sources: allSources(...GROK_SOURCES, ...AREVIEW_SOURCES, 'jira', 'github'), asOf: '2026-11-20' }
const run = (id, rows, extra = {}) => PIPELINE_METRICS[id](rows, { ...ctx, ...extra })
const numbers = ({ k, n, pending }) => ({ k, n, pending })

const grokCall = tc('G1', { triage: 'possible-prod', inSummary: true })
const areviewCall = ar('A1', { triage: 'possible-prod' })

describe('a test-changed-only clearance settles a POSSIBLE PROD call as a false prod call, both origins', () => {
  it('a Grok call, matched by its ledger row id', () => {
    expect(numbers(run('review.prod-precision', [grokCall]))).toEqual({ k: 0, n: 0, pending: 1 })
    expect(numbers(run('review.prod-precision', [grokCall, clearanceRow(grokCall.id)]))).toEqual({ k: 0, n: 1, pending: 0 })
  })

  it('an areview call, matched by the areview row id of its caseId', () => {
    expect(numbers(run('areview.prod-precision', [areviewCall, clearanceRow(areviewCall.id)]))).toEqual({ k: 0, n: 1, pending: 0 })
  })

  it('a clearance on one origin\'s call never settles the other origin\'s call on the same TC', () => {
    const rows = [tc('T1', { triage: 'possible-prod', inSummary: true }), ar('T1', { triage: 'possible-prod' })]
    expect(numbers(run('review.prod-precision', [...rows, clearanceRow(rows[1].id)]))).toEqual({ k: 0, n: 0, pending: 1 })
    expect(numbers(run('areview.prod-precision', [...rows, clearanceRow(rows[0].id)]))).toEqual({ k: 0, n: 0, pending: 1 })
  })

  it('product-changed-only, both, neither and unknown (null) attributions settle nothing', () => {
    ;['product-changed-only', 'both', 'neither', null].forEach((attribution) =>
      expect([attribution, numbers(run('review.prod-precision', [grokCall, clearanceRow(grokCall.id, { attribution })]))]).toEqual([attribution, { k: 0, n: 0, pending: 1 }]))
  })

  it('a clearance observed before the call settles nothing', () => {
    expect(numbers(run('review.prod-precision', [grokCall, clearanceRow(grokCall.id, { date: '2026-10-31' })]))).toEqual({ k: 0, n: 0, pending: 1 })
    expect(numbers(run('review.prod-precision', [grokCall, clearanceRow(grokCall.id, { date: '2026-11-01' })]))).toEqual({ k: 0, n: 1, pending: 0 })
  })

  it('earlier sources in the order win: a hand verdict, a known issue or product evidence outrank it', () => {
    const cleared = (call) => [call, clearanceRow(call.id)]
    expect(numbers(run('review.prod-precision', cleared(tc('G2', { triage: 'possible-prod', hand: 'product', inSummary: true }))))).toEqual({ k: 1, n: 1, pending: 0 })
    expect(numbers(run('review.prod-precision', cleared(tc('G3', { triage: 'possible-prod', known: true, inSummary: true }))))).toEqual({ k: 1, n: 1, pending: 0 })
    const bounced = [...cleared(tc('G4', { triage: 'possible-prod', inSummary: true })), fix('G4', { bounced: true, bouncedAt: '2026-11-02' })]
    expect(numbers(run('review.prod-precision', bounced))).toEqual({ k: 1, n: 1, pending: 0 })
  })

  it('an owner answer still wins over a clearance', () => {
    const answered = { ...grokCall, verdictOverride: 'real', corrections: [{ field: 'verdict', to: 'real', reason: 'r', at: '2026-11-10T00:00:00Z' }] }
    expect(numbers(run('review.prod-precision', [answered, clearanceRow(grokCall.id)]))).toEqual({ k: 1, n: 1, pending: 0 })
  })

  it('a cleared call is settled, so it is not unchecked', () => {
    expect(run('review.unchecked-prod', [grokCall]).k).toBe(1)
    expect(run('review.unchecked-prod', [grokCall, clearanceRow(grokCall.id)]).k).toBe(0)
  })

  it('--trace lists the clearance: event ref, commit range and product versions', () => {
    const result = run('review.prod-precision', [grokCall, clearanceRow(grokCall.id, { n: 7 })], { includeUnits: true })
    expect(traceOf(result).misses).toEqual([{
      rowId: grokCall.id, corrected: false, source: grokCall.source,
      settlement: {
        by: 'clearance', ref: 'output/automation-review/registry/outcomes.jsonl#L7', observedAt: '2026-11-05T05:00:00Z',
        attribution: 'test-changed-only', commits: 'aaaaaaa1..bbbbbbb2', productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' },
        failRun: 'grok:2026-11-01', passRun: 'afternoon:2026-11-05',
      },
    }])
  })

  it('an unknown commit shows as ? in the range', () => {
    const result = run('review.prod-precision', [grokCall, clearanceRow(grokCall.id, { failCommit: null })], { includeUnits: true })
    expect(traceOf(result).misses[0].settlement.commits).toBe('?..bbbbbbb2')
  })
})

describe('local hand verdicts settle areview calls like Grok hand verdicts settle Grok calls', () => {
  it('the call\'s own verdict, and a conclusive verdict on the same TC within 7 days', () => {
    expect(numbers(run('areview.prod-precision', [ar('A2', { triage: 'possible-prod', hand: 'hand-pass' })]))).toEqual({ k: 0, n: 1, pending: 0 })
    const nearby = [ar('A3', { triage: 'possible-prod' }), ar('A3', { triage: 'possible-prod', hand: 'product' }, '2026-11-06')]
    expect(numbers(run('areview.prod-precision', nearby))).toEqual({ k: 2, n: 2, pending: 0 })
    const far = [ar('A4', { triage: 'possible-prod' }), ar('A4', { triage: 'possible-prod', hand: 'product' }, '2026-11-09')]
    expect(numbers(run('areview.prod-precision', far))).toEqual({ k: 1, n: 1, pending: 1 })
  })

  it('an inherited sibling verdict settles too, flagged inherited in the trace', () => {
    const sibling = ar('A5', { triage: 'possible-prod', hand: 'product', handVerdict: 'FAIL PRODUCT', inherited: true })
    const result = run('areview.prod-precision', [sibling], { includeUnits: true })
    expect(numbers(result)).toEqual({ k: 1, n: 1, pending: 0 })
    expect(traceOf(result).hits[0].settlement).toEqual({ by: 'hand', inherited: true, verdict: 'FAIL PRODUCT' })
  })

  it('an areview hand verdict never settles a Grok call, nor a Grok verdict an areview call (nearby included)', () => {
    const rows = [tc('T2', { triage: 'possible-prod', inSummary: true }), ar('T2', { triage: 'possible-prod', hand: 'product' }, '2026-11-03')]
    expect(numbers(run('review.prod-precision', rows))).toEqual({ k: 0, n: 0, pending: 1 })
    const other = [ar('T3', { triage: 'possible-prod' }), tc('T3', { triage: 'possible-prod', hand: 'product', inSummary: true }, { id: 'pipeline-tc:2026-11-03:JOB:T3', date: '2026-11-03' })]
    expect(numbers(run('areview.prod-precision', other))).toEqual({ k: 0, n: 0, pending: 1 })
  })
})
