import { describe, expect, it } from 'vitest'
import { buildPhase3Description } from '../../lib/phaseDescriptions/phase3.mjs'

describe('Phase 3 description — Acceptance Criteria Traceability', () => {
  it('includes ## Acceptance Criteria Traceability in the scaffold heading list', () => {
    const prompt = buildPhase3Description('BCED-4819', '/tmp/run', {})
    expect(prompt).toContain('## Acceptance Criteria Traceability')
  })

  it('documents the AC traceability table schema with the required columns', () => {
    const prompt = buildPhase3Description('BCED-4819', '/tmp/run', {})
    expect(prompt).toContain('ac_id')
    expect(prompt).toContain('ac_text')
    expect(prompt).toContain('journey_label')
    expect(prompt).toContain('scenario_unit_ids')
    expect(prompt).toMatch(/happy-path/)
    expect(prompt).toMatch(/interruption/)
    expect(prompt).toMatch(/error-recovery/)
  })

  it('documents the _no acceptance criteria found_ degradation rule', () => {
    const prompt = buildPhase3Description('BCED-4819', '/tmp/run', {})
    expect(prompt).toContain('_no acceptance criteria found_')
  })
})
