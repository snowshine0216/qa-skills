import { describe, it, expect } from 'vitest'
import {
  overlapRatio,
  areEquivalentScenarioTitles,
  hasContradictoryTokens,
  areEquivalentScenarioEntries,
  areRelatedScenarioEntries,
  classifyAuditCurrentStatus,
} from '../../lib/scenarioOps/scenarioEquivalence.mjs'

// Focused unit tests for the scenario-equivalence leaf extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('overlapRatio', () => {
  it('returns 0 when either token list is empty', () => {
    expect(overlapRatio([], ['a'])).toBe(0)
  })

  it('computes overlap over the larger set', () => {
    expect(overlapRatio(['a', 'b'], ['a'])).toBe(0.5)
  })
})

describe('areEquivalentScenarioTitles', () => {
  it('treats identical titles as equivalent', () => {
    expect(areEquivalentScenarioTitles('Same Title', 'Same Title')).toBe(true)
  })

  it('rejects titles containing contradictory tokens even with high overlap', () => {
    expect(areEquivalentScenarioTitles('enable feature toggle button', 'disable feature toggle button')).toBe(false)
  })
})

describe('hasContradictoryTokens', () => {
  it('flags an enable/disable pair', () => {
    expect(hasContradictoryTokens(['enable'], ['disable'])).toBe(true)
  })

  it('treats highly overlapping token sets as non-contradictory', () => {
    expect(hasContradictoryTokens(['enable', 'feature', 'toggle', 'button', 'menu'], ['enable', 'feature', 'toggle', 'button', 'menu'])).toBe(false)
  })
})

describe('areEquivalentScenarioEntries', () => {
  it('returns false when the after entry is missing', () => {
    expect(areEquivalentScenarioEntries({ topLayer: 'A', title: 'T', block: 'x' }, undefined)).toBe(false)
  })
})

describe('areRelatedScenarioEntries', () => {
  it('returns false when top layer differs and allowTopLayerChange is not set', () => {
    const before = { topLayer: 'A', title: 'Login flow', block: 'steps' }
    const after = { topLayer: 'B', title: 'Login flow', block: 'steps' }
    expect(areRelatedScenarioEntries(before, after)).toBe(false)
  })
})

describe('classifyAuditCurrentStatus', () => {
  it('classifies common status phrasings', () => {
    expect(classifyAuditCurrentStatus('Out of Scope')).toBe('out_of_scope')
    expect(classifyAuditCurrentStatus('deferred to next release')).toBe('deferred')
    expect(classifyAuditCurrentStatus('removed')).toBe('removed')
    expect(classifyAuditCurrentStatus('split into two')).toBe('split')
    expect(classifyAuditCurrentStatus('clarified wording')).toBe('clarified')
    expect(classifyAuditCurrentStatus('preserved as-is')).toBe('preserved')
    expect(classifyAuditCurrentStatus('unrecognized value')).toBe('other')
  })
})
