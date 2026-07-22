import { describe, expect, it } from 'vitest'
import { buildPhase5aDescription } from '../../lib/phaseDescriptions/phase5a.mjs'
import { COVERAGE_COMPLETENESS_LENSES } from '../../lib/reviewContracts/qaPlanValidators.mjs'

const baseArgs = {
  featureId: 'BCED-4819',
  runDir: '/tmp/run',
  paths: {
    inputDraftPath: '/tmp/run/drafts/qa_plan_phase4a_r1.md',
    outputDraftPath: '/tmp/run/drafts/qa_plan_phase5a_r1.md',
  },
}

describe('Phase 5a description — Coverage Completeness Lens Audit enumeration', () => {
  it('says "nine" lenses, not "seven"', () => {
    const prompt = buildPhase5aDescription(baseArgs)
    expect(prompt).toContain('nine feature-agnostic lenses')
    expect(prompt).not.toMatch(/seven feature-agnostic lenses/)
    expect(prompt).not.toMatch(/All seven lens rows/)
    expect(prompt).toContain('All nine lens rows MUST be present')
  })

  it('enumerates all 9 lens ids from the validator-canonical COVERAGE_COMPLETENESS_LENSES list', () => {
    const prompt = buildPhase5aDescription(baseArgs)
    expect(COVERAGE_COMPLETENESS_LENSES).toHaveLength(9)
    for (const lens of COVERAGE_COMPLETENESS_LENSES) {
      expect(prompt).toContain(lens.id)
    }
  })

  it('includes NEGATIVE_OF_POSITIVE with a parenthetical description', () => {
    const prompt = buildPhase5aDescription(baseArgs)
    expect(prompt).toMatch(
      /NEGATIVE_OF_POSITIVE \(for every positive rule the design enumerates/,
    )
  })

  it('includes CROSS_REF_FAMILY_ENUMERATION with a parenthetical description', () => {
    const prompt = buildPhase5aDescription(baseArgs)
    expect(prompt).toMatch(
      /CROSS_REF_FAMILY_ENUMERATION \(when the feature touches an entity that holds multiple distinct families of cross-references/,
    )
  })
})
