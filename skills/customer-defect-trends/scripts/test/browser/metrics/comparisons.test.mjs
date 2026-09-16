import { describe, expect, it } from 'vitest'
import { renderComparisons } from '../../../../static/metrics/comparisons.mjs'

const cells = Object.freeze({
  n11: { count: 1, ids: ['change-1'] },
  n10: { count: 1, ids: ['change-2'] },
  n01: { count: 0, ids: [] },
  n00: { count: 2, ids: ['change-3', 'change-4'] },
})

describe('renderComparisons hypothesis tables', () => {
  it('comparison cards show hypothesis gate reason exclusions exact members and the exploratory label', () => {
    const findings = [
      {
        findingId: 'association:missing-contract-validation:scope-a',
        hypothesisId: 'missing-contract-validation',
        surface: 'Library',
        gate: { status: 'evaluable' },
        exploratory: true,
        cells,
        excludedRows: [
          { id: 'unknown-factor', reason: 'unknown-factor' },
          { id: 'pilot-a', reason: 'selected-only-control' },
        ],
        uncertainty: {
          method: 'simultaneous-exact-binomial-clopper-pearson',
          familywiseAlpha: 0.05,
          riskRatio: { lo: null, hi: null, hiKind: 'unbounded' },
          eligibility: { status: 'not-evaluable', reason: 'inference-not-eligible' },
        },
      },
      {
        findingId: 'association:incomplete-cross-layer-repair-validation:scope-a',
        hypothesisId: 'incomplete-cross-layer-repair-validation',
        surface: 'Library',
        gate: {
          status: 'not-evaluable',
          reason: 'missing-source',
          missing: ['repair-history'],
        },
        exploratory: true,
        cells: null,
      },
    ]
    const html = renderComparisons(findings)
    expect(html).toMatch(/data-comparison-exploratory="true"[^>]*>Exploratory/)
    expect(html).toMatch(/data-hypothesis-gate="evaluable"/)
    expect(html).toMatch(/unknown-factor · unknown-factor/)
    expect(html).toMatch(/pilot-a · selected-only-control/)
    expect(html).toMatch(/data-comparison-cell="n11"[^>]*>n11 · 1</)
    expect(html).toMatch(/data-comparison-cell="n00"[^>]*>n00 · 2</)
    expect(html).toMatch(/data-hypothesis-gate="not-evaluable"/)
    expect(html).toMatch(/missing-source/)
    expect(html).toMatch(/repair-history/)
    const missingSourceCard = html.match(
      /<article[^>]*incomplete-cross-layer-repair-validation[\s\S]*?<\/article>/,
    )?.[0] ?? ''
    expect(missingSourceCard).not.toMatch(/data-comparison-cell=/)
    expect(html).toMatch(/Actual release comparison evidence/)
    expect(html).toMatch(/Hermetic demonstrations cannot stand in for acquired release evidence/)
  })
})
