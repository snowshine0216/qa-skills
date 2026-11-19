// The "Show the N behind this" link on a rate (SPEC-data-accuracy §4.5).
import { describe, expect, it } from 'vitest'
import { resultCell, unitsLink } from '../../../ui/js/render/result.js'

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
