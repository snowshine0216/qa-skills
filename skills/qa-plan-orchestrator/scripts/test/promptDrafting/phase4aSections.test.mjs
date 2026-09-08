// Characterization test for the phase-4a prompt section renderers
// extracted out of phase4a.mjs (module decomposition batch 1b). Pins each
// section function's own text through its new leaf-module export surface.
// The assembled prompt's byte-identity is separately pinned (unchanged) by
// scripts/test/phaseDescriptions.byteIdentical.test.mjs and the other
// phase4a-focused suites (phase4aBreakdown, phase4aExhaustive,
// phaseDescriptions.phase4a.acAndGesture, phaseDescriptions.phase4a.pendingReview).
import { describe, it, expect } from 'vitest'
import {
  buildEvidenceIntroSection,
  buildMetadataHeaderSection,
  buildPreRequisitesSection,
  buildCoverageMandateSection,
  buildDesignVocabularySection,
} from '../../lib/phaseDescriptions/phase4aEvidenceSections.mjs'
import {
  buildScenarioSyntaxSection,
  buildSurfaceModeMatrixSection,
  buildDimensionIterationSection,
  buildCommonSetupSection,
  buildTailIntroSection,
  buildAcceptanceCriteriaJourneySection,
} from '../../lib/phaseDescriptions/phase4aScenarioSections.mjs'

const ARGS = { featureId: 'FEAT1', runDir: '/run/FEAT1', paths: { outputDraftPath: '/run/FEAT1/drafts/qa_plan_phase4a_r1.md' } }

describe('phase4aEvidenceSections', () => {
  it('buildEvidenceIntroSection interpolates runDir/featureId/paths and has no leading/trailing blank line', () => {
    const text = buildEvidenceIntroSection(ARGS)
    expect(text.startsWith('Read the following source evidence')).toBe(true)
    expect(text).toContain('/run/FEAT1/context/confluence_design_FEAT1.md')
    expect(text.endsWith('/run/FEAT1/drafts/qa_plan_phase4a_r1.md.')).toBe(true)
  })

  it('buildMetadataHeaderSection is static and pins the H1 metadata header contract', () => {
    const text = buildMetadataHeaderSection()
    expect(text).toContain('## Required: H1 metadata header format')
    expect(text.endsWith('Use the table form. Always.')).toBe(true)
  })

  it('buildPreRequisitesSection is static and pins the two fixture-form contract', () => {
    const text = buildPreRequisitesSection()
    expect(text).toContain('## Required: Pre-Requisites section')
    expect(text).toContain('Form A — fixtures required.')
    expect(text).toContain('Form B — no fixtures required.')
  })

  it('buildCoverageMandateSection is static and pins the banned-tokens list', () => {
    const text = buildCoverageMandateSection()
    expect(text.startsWith('Coverage mandate:')).toBe(true)
    expect(text).toContain('Banned implementation tokens')
  })

  it('buildDesignVocabularySection interpolates runDir/featureId into the design-contracts path', () => {
    const text = buildDesignVocabularySection({ runDir: ARGS.runDir, featureId: ARGS.featureId })
    expect(text).toContain('## DESIGN-VOCABULARY EXEMPTION')
    expect(text).toContain('/run/FEAT1/context/design_contracts_FEAT1.md')
    expect(text).toContain('/run/FEAT1/context/figma_metadata_FEAT1.md')
  })
})

describe('phase4aScenarioSections', () => {
  it('buildScenarioSyntaxSection is static and pins the priority-tag worked example', () => {
    const text = buildScenarioSyntaxSection()
    expect(text.startsWith('Scenario syntax (MANDATORY)')).toBe(true)
    expect(text).toContain('* <P0> open a saved report')
  })

  it('buildSurfaceModeMatrixSection interpolates runDir into the coverage_spine.json path', () => {
    const text = buildSurfaceModeMatrixSection({ runDir: ARGS.runDir })
    expect(text).toContain('## Surface×mode matrix (mandatory)')
    expect(text).toContain('/run/FEAT1/coverage_spine.json')
  })

  it('buildDimensionIterationSection interpolates runDir into the dimensions[] references', () => {
    const text = buildDimensionIterationSection({ runDir: ARGS.runDir })
    expect(text).toContain('## Dimension iteration')
    expect(text).toContain('/run/FEAT1/coverage_spine.json` `dimensions[]`')
  })

  it('buildDimensionIterationSection teaches the value-role drafting rules (Task 4B)', () => {
    const text = buildDimensionIterationSection({ runDir: ARGS.runDir })
    expect(text).toContain('## Value roles')
    expect(text).toMatch(/one scenario per representative/i)
    expect(text).toMatch(/collapsed members/i)
    expect(text).toMatch(/equivalence claim/i)
    expect(text).toMatch(/one direct scenario per promoted value/i)
    expect(text).toMatch(/boundar/i)
  })

  it('buildDimensionIterationSection teaches that unit-coverage suggestions are additional', () => {
    const text = buildDimensionIterationSection({ runDir: ARGS.runDir })
    expect(text).toContain('unit-coverage suggestions are additional')
  })

  it('buildCommonSetupSection is static and pins the CS-N grammar', () => {
    const text = buildCommonSetupSection()
    expect(text).toContain('## Common Setup (mandatory when preambles repeat)')
    expect(text).toContain('### CS-1')
  })

  it('buildTailIntroSection interpolates runDir and ends without a trailing period-newline', () => {
    const text = buildTailIntroSection({ runDir: ARGS.runDir })
    expect(text).toContain('save any new artifact under /run/FEAT1/context')
    expect(text.endsWith('before finishing.')).toBe(true)
  })

  it('buildAcceptanceCriteriaJourneySection interpolates runDir/featureId/paths and has no leading blank line', () => {
    const text = buildAcceptanceCriteriaJourneySection(ARGS)
    expect(text.startsWith('ACCEPTANCE CRITERIA TAGGING')).toBe(true)
    expect(text).toContain('/run/FEAT1/context/coverage_ledger_FEAT1.md')
    expect(text).toContain('MANDATORY FINAL CHECKLIST before writing /run/FEAT1/drafts/qa_plan_phase4a_r1.md:')
    expect(text.endsWith('the retry loop will fail this phase otherwise.')).toBe(true)
  })
})
