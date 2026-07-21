import { describe, it, expect } from 'vitest'
import { validatePhase4aSubcategoryDraft } from '../../lib/layeringContracts/phase4aLayeringContract.mjs'
import { validateCanonicalLayerCompleteness, validatePhase4bCategoryLayering } from '../../lib/layeringContracts/phase4bLayeringContract.mjs'

// Focused unit tests for the phase4a/phase4b layering contracts extracted
// from qaPlanValidators.mjs in Batch 3B (phase4a was the 56-line
// validatePhase4aSubcategoryDraft). Imported from physical home, not the facade.

describe('validatePhase4aSubcategoryDraft', () => {
  it('requires at least one subcategory block', () => {
    const result = validatePhase4aSubcategoryDraft('')
    expect(result.failures).toContain('Phase 4a draft must contain at least one subcategory block.')
  })

  it('rejects a draft that already uses a canonical top-layer grouping', () => {
    const content = '- EndToEnd\n    - Sub\n        - <P1> Scenario'
    const result = validatePhase4aSubcategoryDraft(content)
    expect(result.failures.some((f) => f.includes('canonical top-layer grouping'))).toBe(true)
  })

  it('flags a subcategory block missing a scenario layer', () => {
    const content = '- Sub\n        - deeply nested, not at the scenario-layer indent'
    const result = validatePhase4aSubcategoryDraft(content)
    expect(result.failures.some((f) => f.includes('missing a scenario layer'))).toBe(true)
  })

  it('warns when a leaked self-check section is stripped', () => {
    const content = '- Sub\n    - <P1> Scenario\n## Final Self-Check\n- leaked item'
    const result = validatePhase4aSubcategoryDraft(content)
    expect(result.warnings.some((w) => w.includes('leaked self-check section'))).toBe(true)
  })
})

describe('validateCanonicalLayerCompleteness', () => {
  it('lists every missing canonical top layer', () => {
    const result = validateCanonicalLayerCompleteness('')
    expect(result.failures.some((f) => f.includes('EndToEnd'))).toBe(true)
  })

  it('honors skipLayers', () => {
    const result = validateCanonicalLayerCompleteness('', { skipLayers: ['EndToEnd', 'Core Functional Flows', 'Error Handling / Recovery', 'Regression / Known Risks', 'Compatibility', 'Security', 'i18n', 'Accessibility', 'Performance / Resilience', 'Out of Scope / Assumptions'] })
    expect(result.ok).toBe(true)
  })
})

describe('validatePhase4bCategoryLayering', () => {
  it('requires at least one canonical top-layer category', () => {
    const result = validatePhase4bCategoryLayering('- Custom Non-Canonical Layer')
    expect(result.failures.some((f) => f.includes('must include canonical top-layer categories'))).toBe(true)
  })

  it('requires both subcategory and scenario layers under a canonical top layer', () => {
    const content = '- EndToEnd\n    * Sub\n'
    const result = validatePhase4bCategoryLayering(content)
    expect(result.failures.some((f) => f.includes('must contain both a subcategory layer and a scenario layer'))).toBe(true)
  })
})
