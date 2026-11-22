// Clearance as an areview.* settlement source (SPEC-scorecard-areview §2, T20): a
// test-changed-only clearance on the call, observed on or after it, settles a POSSIBLE PROD call as a
// false prod call, beside "a script fix stayed green 14 days" in the order. Other attributions never
// settle. Hand verdicts settle automation-review calls (7-day match, inherited sibling verdicts
// flagged in the trace); the Grok review.* metrics are removed (SPEC-verify-areview-cost D6). Pure.
import { describe, expect, it } from 'vitest'
import { PIPELINE_METRICS } from '../../lib/metrics/pipeline.mjs'
import { traceOf } from '../../lib/metrics/trace.mjs'
import { allSources, fix, tc } from './fixtures.mjs'
import { ar, clearanceRow } from './clearanceFixtures.mjs'

const AREVIEW_SOURCES = ['areview-summary', 'areview-hand', 'areview-outcomes']
const ctx = { sources: allSources(...AREVIEW_SOURCES, 'jira', 'github'), asOf: '2026-11-20' }
const run = (id, rows, extra = {}) => PIPELINE_METRICS[id](rows, { ...ctx, ...extra })
const numbers = ({ k, n, pending }) => ({ k, n, pending })

const areviewCall = ar('A1', { triage: 'possible-prod' })

describe('a test-changed-only clearance settles a POSSIBLE PROD call as a false prod call', () => {
  it('an areview call, matched by the areview row id of its caseId', () => {
    expect(numbers(run('areview.prod-precision', [areviewCall]))).toEqual({ k: 0, n: 0, pending: 1 })
    expect(numbers(run('areview.prod-precision', [areviewCall, clearanceRow(areviewCall.id)]))).toEqual({ k: 0, n: 1, pending: 0 })
  })

  it('a clearance on a Grok-era call never settles the automation-review call on the same TC', () => {
    const rows = [tc('T1', { triage: 'possible-prod', inSummary: true }), ar('T1', { triage: 'possible-prod' })]
    expect(numbers(run('areview.prod-precision', [...rows, clearanceRow(rows[0].id)]))).toEqual({ k: 0, n: 0, pending: 1 })
  })

  it('product-changed-only, both, neither and unknown (null) attributions settle nothing', () => {
    ;['product-changed-only', 'both', 'neither', null].forEach((attribution) =>
      expect([attribution, numbers(run('areview.prod-precision', [areviewCall, clearanceRow(areviewCall.id, { attribution })]))]).toEqual([attribution, { k: 0, n: 0, pending: 1 }]))
  })

  it('a clearance observed before the call settles nothing', () => {
    expect(numbers(run('areview.prod-precision', [areviewCall, clearanceRow(areviewCall.id, { date: '2026-10-31' })]))).toEqual({ k: 0, n: 0, pending: 1 })
    expect(numbers(run('areview.prod-precision', [areviewCall, clearanceRow(areviewCall.id, { date: '2026-11-01' })]))).toEqual({ k: 0, n: 1, pending: 0 })
  })

  it('earlier sources in the order win: a hand verdict, a known issue or product evidence outrank it', () => {
    const cleared = (call) => [call, clearanceRow(call.id)]
    expect(numbers(run('areview.prod-precision', cleared(ar('G2', { triage: 'possible-prod', hand: 'product' }))))).toEqual({ k: 1, n: 1, pending: 0 })
    expect(numbers(run('areview.prod-precision', cleared(ar('G3', { triage: 'possible-prod', known: true }))))).toEqual({ k: 1, n: 1, pending: 0 })
    const bounced = [...cleared(ar('G4', { triage: 'possible-prod' })), fix('G4', { bounced: true, bouncedAt: '2026-11-02' })]
    expect(numbers(run('areview.prod-precision', bounced))).toEqual({ k: 1, n: 1, pending: 0 })
  })

  it('an owner answer still wins over a clearance', () => {
    const answered = { ...areviewCall, verdictOverride: 'real', corrections: [{ field: 'verdict', to: 'real', reason: 'r', at: '2026-11-10T00:00:00Z' }] }
    expect(numbers(run('areview.prod-precision', [answered, clearanceRow(areviewCall.id)]))).toEqual({ k: 1, n: 1, pending: 0 })
  })

  it('a cleared call is settled, so it is not unchecked', () => {
    expect(run('areview.unchecked-prod', [areviewCall]).k).toBe(1)
    expect(run('areview.unchecked-prod', [areviewCall, clearanceRow(areviewCall.id)]).k).toBe(0)
  })

  it('--trace lists the clearance: event ref, commit range and product versions', () => {
    const result = run('areview.prod-precision', [areviewCall, clearanceRow(areviewCall.id, { n: 7 })], { includeUnits: true })
    expect(traceOf(result).misses).toEqual([{
      rowId: areviewCall.id, corrected: false, source: areviewCall.source,
      settlement: {
        by: 'clearance', ref: 'output/automation-review/registry/outcomes.jsonl#L7', observedAt: '2026-11-05T05:00:00Z',
        attribution: 'test-changed-only', commits: 'aaaaaaa1..bbbbbbb2', productVersion: { from: '11.6.1100.01311', to: '11.6.1100.01311' },
        failRun: 'grok:2026-11-01', passRun: 'afternoon:2026-11-05',
      },
    }])
  })

  it('an unknown commit shows as ? in the range', () => {
    const result = run('areview.prod-precision', [areviewCall, clearanceRow(areviewCall.id, { failCommit: null })], { includeUnits: true })
    expect(traceOf(result).misses[0].settlement.commits).toBe('?..bbbbbbb2')
  })
})

describe('local hand verdicts settle areview calls', () => {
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

  it('a Grok-era hand verdict never settles an areview call (nearby included)', () => {
    const other = [ar('T3', { triage: 'possible-prod' }), tc('T3', { triage: 'possible-prod', hand: 'product', inSummary: true }, { id: 'pipeline-tc:2026-11-03:JOB:T3', date: '2026-11-03' })]
    expect(numbers(run('areview.prod-precision', other))).toEqual({ k: 0, n: 0, pending: 1 })
  })
})
