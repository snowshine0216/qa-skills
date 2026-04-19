import { describe, it, expect } from 'vitest'
import { ENHANCEMENT_HINTS, getHint, toSnakeCase } from '../enhancementHints.mjs'

// Labels are the exact strings passed to assertValidation(result, label) in
// skills/qa-plan-orchestrator/scripts/lib/runPhase.mjs for phase4a-phase6.
// Keep this list in sync with postValidatePhase4a/4b/5a/5b/6.
const POST_VALIDATOR_LABELS = [
  // phase4a
  'phase4a round progression', 'phase4a subcategory draft',
  'phase4a draft', 'phase4a journey synthesis table',
  // phase4b
  'phase4b round progression', 'phase4b coverage preservation',
  'phase4b journey synthesis preservation', 'phase4b category layering',
  'phase4b canonical layer completeness', 'phase4b hierarchy',
  'phase4b executable steps', 'phase4b e2e minimum',
  // phase5a
  'phase5a context coverage audit', 'phase5a coverage preservation audit',
  'phase5a section review checklist', 'phase5a artifact inventory coverage',
  'phase5a journey synthesis preservation', 'phase5a review delta',
  'phase5a executable steps', 'phase5a round progression',
  'phase5a acceptance gate',
  // phase5b
  'phase5b round progression', 'phase5b executable steps',
  'phase5b reviewed coverage preservation',
  'phase5b journey synthesis preservation', 'phase5b checkpoint audit',
  'phase5b checkpoint delta',
  // phase6
  'phase6 round progression', 'phase6 reviewed coverage preservation',
  'phase6 journey synthesis preservation', 'phase6 final layering',
  'phase6 executable steps', 'phase6 hierarchy', 'phase6 e2e minimum',
  'phase6 quality delta',
]

describe('enhancementHints', () => {
  it('toSnakeCase normalizes labels to snake_case identifiers', () => {
    expect(toSnakeCase('phase4a journey synthesis table')).toBe('phase4a_journey_synthesis_table')
    expect(toSnakeCase('Phase6  Quality   Delta')).toBe('phase6_quality_delta')
  })

  it('every post-validator label has a dedicated hint entry', () => {
    const missing = []
    for (const label of POST_VALIDATOR_LABELS) {
      const key = toSnakeCase(label)
      if (!Object.prototype.hasOwnProperty.call(ENHANCEMENT_HINTS, key)) {
        missing.push(key)
      }
    }
    expect(missing).toEqual([])
  })

  it('each hint entry has both why_summary and enhancement_suggestion', () => {
    for (const [name, hint] of Object.entries(ENHANCEMENT_HINTS)) {
      expect(hint.why_summary, `${name}.why_summary`).toBeTypeOf('string')
      expect(hint.why_summary.length, `${name}.why_summary non-empty`).toBeGreaterThan(10)
      expect(hint.enhancement_suggestion, `${name}.enhancement_suggestion`).toBeTypeOf('string')
      expect(hint.enhancement_suggestion.length, `${name}.enhancement_suggestion non-empty`).toBeGreaterThan(10)
    }
  })

  it('getHint returns fallback for unknown names', () => {
    const hint = getHint('made_up_validator_name')
    expect(hint.why_summary).toMatch(/made_up_validator_name/)
    expect(hint.enhancement_suggestion).toMatch(/no targeted enhancement hint/i)
  })

  it('getHint returns the table entry for known names', () => {
    const hint = getHint('phase4a_journey_synthesis_table')
    expect(hint.why_summary).toMatch(/journey/i)
    expect(hint.enhancement_suggestion).toMatch(/prompt/i)
  })
})
