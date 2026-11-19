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
