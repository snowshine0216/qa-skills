import { describe, expect, it } from 'vitest'
import { buildPhase4aDescription } from '../../lib/phaseDescriptions/phase4a.mjs'

const baseArgs = {
  featureId: 'BCED-4819',
  runDir: '/tmp/run',
  paths: { outputDraftPath: '/tmp/run/drafts/qa_plan_phase4a_r1.md' },
  task: { feature_classification: 'user_facing' },
  featureTokenBlock: '',
}

describe('Phase 4a description — AC tagging rule', () => {
  it('instructs the drafter to prefix EndToEnd scenarios with [AC<N>]', () => {
    const prompt = buildPhase4aDescription(baseArgs)
    expect(prompt).toContain('[AC')
    expect(prompt).toMatch(/EndToEnd/i)
    expect(prompt).toContain('Acceptance Criteria Traceability')
  })

  it('explains the synthesis-journey escape hatch via Journey Synthesis Table', () => {
    const prompt = buildPhase4aDescription(baseArgs)
    expect(prompt).toMatch(/synthesis journey/i)
    expect(prompt).toContain('na_justification')
  })
})

describe('Phase 4a description — gesture-fidelity rule', () => {
  it('instructs the drafter to use actual_gesture verbatim and forbids misleading_shorthand', () => {
    const prompt = buildPhase4aDescription(baseArgs)
    expect(prompt).toContain('## Trigger Gestures')
    expect(prompt).toContain('actual_gesture')
    expect(prompt).toContain('misleading_shorthand')
  })

  it('documents the degradation path when figma_metadata is absent or empty', () => {
    const prompt = buildPhase4aDescription(baseArgs)
    expect(prompt).toContain('_no trigger gestures captured_')
  })
})

describe('Phase 4a description — existing rules unchanged', () => {
  it('still requires the Journey Synthesis Table heading', () => {
    const prompt = buildPhase4aDescription(baseArgs)
    expect(prompt).toContain('## Journey Synthesis Table')
  })

  it('still names the Pre-Requisites section', () => {
    const prompt = buildPhase4aDescription(baseArgs)
    expect(prompt).toContain('Pre-Requisites')
  })
})
