// The "Show the N behind this" link on a rate (SPEC-data-accuracy §4.5).
import { describe, expect, it } from 'vitest'
import { resultCell, unitsLink, valueText } from '../../../ui/js/render/result.js'

const rate = (patch = {}) => ({ metricId: 'escape.recall', kind: 'rate', state: 'ok', value: 19 / 24, k: 19, n: 24, pending: 0, corrected: 3, ci: { lower: 0.6, upper: 0.9 }, ...patch })

describe('unitsLink', () => {
  it('N is hits + misses + pending', () => {
    expect(unitsLink(rate({ k: 6, n: 10, pending: 26 }))).toBe('<button type="button" class="link-button units-link" data-units="escape.recall">Show the 36 behind this</button>')
  })
  it('large counts get thousands separators', () => {
    expect(unitsLink(rate({ k: 1011, n: 1021, pending: 0 }))).toContain('Show the 1,021 behind this')
  })
  it('nothing without units, without a metric id, or for a workflow-scoped rate /api/rows does not split', () => {
    expect(unitsLink(rate({ k: 0, n: 0, pending: 0 }))).toBe('')
    expect(unitsLink(rate({ metricId: undefined }))).toBe('')
    expect(unitsLink(rate({ metricId: 'defect.precision', workflow: 'qa-test-run' }))).toBe('')
  })
  // SPEC-unit-details §2.2: the panel lists only the hits, so the link counts them, 0 included.
  it('a hits-only rate counts its hits and shows 0 when there are none', () => {
    expect(unitsLink(rate({ metricId: 'verify.fallback', k: 0, n: 43, pending: 0 }))).toContain('Show the 0 behind this')
    expect(unitsLink(rate({ metricId: 'verify.fallback', k: 2, n: 43, pending: 1 }))).toContain('Show the 2 behind this')
    expect(unitsLink(rate({ metricId: 'verify.fallback', k: 0, n: 0, pending: 0 }))).toBe('')
    expect(unitsLink(rate({ metricId: 'escape.rate', k: 0, n: 82, pending: 0 }))).toContain('Show the 0 behind this')
    expect(unitsLink(rate({ metricId: 'verify.not-testable', k: 1, n: 9, pending: 0 }))).toContain('Show the 1 behind this')
  })
  it('the metric id is escaped', () => {
    expect(unitsLink(rate({ metricId: 'a"b' }))).toContain('data-units="a&quot;b"')
  })
})

describe('resultCell on a rate', () => {
  it('keeps k / n · pending · corrected; the units link belongs to the function tile, not the cell', () => {
    const html = resultCell(rate({ pending: 2 }))
    expect(html).toContain('19 / 24 · 2 pending · 3 corrected')
    expect(html).not.toContain('data-units')
  })
  it('a count, ratio or unavailable result gets no link', () => {
    expect(resultCell({ metricId: 'escape.by-step', kind: 'count', state: 'ok', count: 6 })).not.toContain('data-units')
    expect(resultCell(rate({ state: 'unavailable', value: null, k: 0, n: 0 }))).not.toContain('data-units')
  })
})

// T22: duration.per-run:areview is kind duration in milliseconds with p50 / p90 (not days with p75).
describe('resultCell on a millisecond duration (duration.per-run:areview)', () => {
  const run = (patch = {}) => ({
    metricId: 'duration.per-run:areview', kind: 'duration', unit: 'ms', state: 'ok', value: 20_520_000, median: 20_520_000,
    p50: 20_520_000, p90: 21_600_000, n: 3, pending: 0, tooFew: true, reasons: [], ...patch,
  })
  it('shows p50 as hours or minutes, then p90 and n; never days or p75', () => {
    const html = resultCell(run())
    expect(html).toContain('<b>5.7 h</b>')
    expect(html).toContain('p50 · p90 6.0 h · n 3 · too few to compare')
    expect(html).not.toContain(' d<')
    expect(html).not.toContain('p75')
    expect(valueText(run({ value: 2_400_000 }))).toBe('40 min')
  })
  it('counts runs not yet complete as pending beside n', () => {
    expect(resultCell(run({ n: 1, pending: 2, tooFew: false }))).toContain('n 1 · 2 pending')
  })
  it('unavailable or error states render as every other result does', () => {
    expect(resultCell(run({ state: 'unavailable', reason: 'NO_UNITS', value: null, p50: null, p90: null, n: 0 }))).toBe('<span class="note">— nothing to measure</span>')
    expect(resultCell(run({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:areview-summary', value: null }))).toContain('chip-pending')
  })
  it('a day turnaround keeps median days with p75', () => {
    const html = resultCell({ metricId: 'turnaround.hand-verdict', kind: 'duration', state: 'ok', value: 1.5, median: 1.5, p75: 2, n: 8 })
    expect(html).toContain('<b>1.5 d</b>')
    expect(html).toContain('median · p75 2 d · n 8')
  })
})

// SPEC-scorecard-areview §2: suspended calls are their own count next to the pending count.
describe('resultCell on a rate with suspended calls', () => {
  it('shows the suspended count after pending, and nothing when there are none', () => {
    expect(resultCell(rate({ pending: 2, suspended: 3, corrected: 0 }))).toContain('19 / 24 · 2 pending · 3 suspended')
    expect(resultCell(rate({ pending: 0, suspended: 0, corrected: 0 }))).not.toContain('suspended')
  })
})

// T43B: cost and time totals count records, AI time comes from record steps, and the wall time is shown beside it.
describe('resultCell on cost and time results from records', () => {
  const total = (metricId, patch = {}) => ({ metricId, kind: 'total', state: 'ok', reasons: [], value: 7_200_000, k: 2, n: 3, ...patch })
  const timeRatio = (patch = {}) => ({ metricId: 'time.active-per-run:plan', kind: 'ratio', state: 'ok', reasons: [], value: 3_600_000, activeMs: 7_200_000, wallMs: 36_000_000, successes: 1, runs: 2, ...patch })

  it('a total says how many records reported, never sessions', () => {
    const html = resultCell(total('cost.total:new-feature-test', { value: 12.5 }))
    expect(html).toContain('2 of 3 records reported')
    expect(html).not.toContain('session')
  })
  it('a partial AI time explains its coverage in records', () => {
    const html = resultCell(total('time.active-total:new-feature-test', { state: 'partial', reasons: ['TIME_COVERAGE:2/3'] }))
    expect(html).toContain('AI time reported for 2 of 3 records')
    expect(html).not.toContain('sessions')
  })
  it('a token coverage reason reads in records', () => {
    const html = resultCell({ metricId: 'tokens.per-success:plan', kind: 'ratio', state: 'partial', reasons: ['TOKEN_COVERAGE:1/2'], value: 3000, tokens: 3000, successes: 1, runs: 2 })
    expect(html).toContain('Tokens reported for 1 of 2 records')
  })
  it('a time ratio names its AI time and the wall time beside it', () => {
    const html = resultCell(timeRatio())
    expect(html).toContain('2.0 h AI time · Wall time 10.0 h · 1 success · 2 runs')
  })
  it('an AI time no record reports says so and still shows the wall time', () => {
    const html = resultCell(timeRatio({ state: 'unavailable', reason: 'TIME_NOT_REPORTED', value: null, activeMs: 0 }))
    expect(html).toContain('no record reports AI time')
    expect(html).toContain('Wall time 10.0 h')
  })
})
