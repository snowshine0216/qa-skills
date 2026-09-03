import { describe, it, expect } from 'vitest'
import { buildChoices, resolveRecommendation } from '../../lib/clarification/choices.mjs'

describe('buildChoices', () => {
  it('always includes reserved unknown and reject_question with null closing_value and impact', () => {
    const choices = buildChoices({ implicatedProperty: 'precondition', citedClosingValues: [] })
    const reserved = choices.filter((choice) => choice.choice_id === 'unknown' || choice.choice_id === 'reject_question')
    expect(reserved).toHaveLength(2)
    for (const choice of reserved) {
      expect(choice.closing_value).toBeNull()
      expect(choice.impact).toBeNull()
    }
  })

  it('omits other for applicability and marks not_applicable impact on that payload', () => {
    const choices = buildChoices({ implicatedProperty: 'applicability' })
    expect(choices.some((choice) => choice.choice_id === 'other')).toBe(false)
    const notApplicable = choices.find((choice) => choice.closing_value?.decision === 'not_applicable')
    const inScope = choices.find((choice) => choice.closing_value?.decision === 'in_scope')
    expect(notApplicable.impact).toBe('not_applicable')
    expect(inScope.impact).toBe('executable')
  })

  it('includes other plus enumerated relations for expected_transition', () => {
    const choices = buildChoices({ implicatedProperty: 'expected_transition' })
    expect(choices.some((choice) => choice.choice_id === 'other')).toBe(true)
    expect(choices.some((choice) => choice.closing_value?.relation === 'appear')).toBe(true)
    expect(choices.filter((choice) => choice.choice_id.startsWith('ch_')).every((choice) => choice.impact === 'executable')).toBe(true)
  })

  it('unions open-property choices by typed closing_value, not label', () => {
    const cited = [
      { statement: 'Open the widget' },
      { statement: 'Open the widget' },
      { statement: 'Tap the overlay' },
    ]
    const choices = buildChoices({ implicatedProperty: 'trigger_action', citedClosingValues: cited })
    const executable = choices.filter((choice) => choice.impact === 'executable')
    expect(executable).toHaveLength(2)
    expect(choices.some((choice) => choice.choice_id === 'other')).toBe(true)
  })
})

describe('resolveRecommendation', () => {
  const choices = buildChoices({ implicatedProperty: 'expected_transition' })
  const appear = choices.find((choice) => choice.closing_value?.relation === 'appear')

  it('keeps a proposed id that exists on the choice list with its rationale', () => {
    expect(resolveRecommendation(appear.choice_id, 'LLM proposed appear', choices)).toEqual({
      recommended_choice_id: appear.choice_id,
      recommendation_rationale: 'LLM proposed appear',
    })
  })

  it('falls back to reserved unknown when the proposal omits recommended_choice_id', () => {
    const result = resolveRecommendation(null, null, choices)
    expect(result.recommended_choice_id).toBe('unknown')
    expect(result.recommended_choice_id).not.toBe(appear.choice_id)
    expect(result.recommended_choice_id).not.toBe('other')
    expect(result.recommendation_rationale).toMatch(/omitted/i)
    expect(result.recommendation_rationale).not.toMatch(/first executable/i)
  })

  it('falls back to reserved unknown when the proposed id is not on the choice list', () => {
    const result = resolveRecommendation('ch_not_present', 'pick this', choices)
    expect(result.recommended_choice_id).toBe('unknown')
    expect(result.recommendation_rationale).toMatch(/omitted/i)
  })
})
