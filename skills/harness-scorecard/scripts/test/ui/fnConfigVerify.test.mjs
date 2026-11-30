// Defect verify tab config (SPEC defect-verify-auto-mode B1): the fallback tile leaves the tab and headline. Pure.
import { describe, expect, it } from 'vitest'
import { HEADLINE, LABELS, SECTIONS } from '../../../ui/js/render/fnConfig.js'
import { LOWER_IS_BETTER } from '../../../ui/js/render/fnTile.js'

describe('Defect verify tab config (B1)', () => {
  it('drops verify.fallback from the Verify section and the Overview headline', () => {
    expect(SECTIONS['defect-verify'].flatMap((s) => s.ids)).toEqual(['verify.precision', 'verify.coverage'])
    expect(HEADLINE['defect-verify']).toEqual(['verify.precision', 'verify.coverage'])
  })

  it('keeps the metric label for its rows view', () => {
    expect(LABELS['verify.fallback']).toBe('AI fell back to a person (block)')
  })

  it('names verify.not-testable and reads it lower-is-better (SPEC defect-verify-verdicts V1.5)', () => {
    expect(LABELS['verify.not-testable']).toBe('Not AI-testable (the AI cannot verify it)')
    expect(LOWER_IS_BETTER.has('verify.not-testable')).toBe(true)
  })
})
