import { describe, expect, it } from 'vitest'
import { assessGeneralizability } from '../lib/generalizability.mjs'

const candidate = overrides => ({
  reviewer_disposition: 'approved',
  feature_specificity: 'potentially_generalizable',
  behavior_risk: 'Asynchronously loaded collections must retain a loading state until the first response resolves.',
  evidence: ['reference-plan.md#async'],
  applies_when: ['a visible surface loads a collection asynchronously'],
  substitution_slots: [{ name: 'surface', description: 'The list-bearing surface' }],
  ...overrides,
})

describe('assessGeneralizability', () => {
  it('accepts reviewed reusable behavior with evidence and substitution slots', () => {
    expect(assessGeneralizability(candidate({}), { sourceFeature: 'BCIN-8194' })).toEqual({ eligible: true, reasons: [] })
  })

  it.each([
    ['feature key', 'Retry BCIN-8194 subscription loading after the first response.'],
    ['object id', 'Replay object ID 0A12BC34DEF56789 after the first response.'],
    ['selector', 'Click [data-testid="bcin-8194-save"] after the first response.'],
    ['environment', 'Retry the request against tec-l-8194 after the first response.'],
  ])('rejects source-specific %s details', (_label, behaviorRisk) => {
    const result = assessGeneralizability(candidate({ behavior_risk: behaviorRisk }), { sourceFeature: 'BCIN-8194' })
    expect(result.eligible).toBe(false)
    expect(result.reasons).toContain('behavior_risk contains source-specific identifiers or environment details')
  })

  it('rejects unreviewed rows and missing contract fields', () => {
    const result = assessGeneralizability(candidate({ reviewer_disposition: 'pending', evidence: [], substitution_slots: [] }))
    expect(result.eligible).toBe(false)
    expect(result.reasons).toEqual(expect.arrayContaining(['reviewer_disposition must be approved', 'evidence is required', 'substitution_slots are required']))
  })
})
