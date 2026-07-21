import { describe, it, expect } from 'vitest'
import { lintGestureShorthand } from '../../lib/reviewContracts/gestureShorthandLint.mjs'

// Focused unit tests for the gesture-shorthand lint extracted from
// qaPlanValidators.mjs in Batch 3B. Imported from physical home, not the facade.

describe('lintGestureShorthand', () => {
  it('is a no-op when either input is missing', () => {
    expect(lintGestureShorthand('', 'figma')).toEqual({ warnings: [] })
    expect(lintGestureShorthand('draft', '')).toEqual({ warnings: [] })
  })

  it('is a no-op when the figma metadata has no captured gestures', () => {
    const figma = '## Trigger Gestures\n_no trigger gestures captured_'
    expect(lintGestureShorthand('draft', figma)).toEqual({ warnings: [] })
  })

  it('flags a leaf step that uses the misleading shorthand for a documented ui_element', () => {
    const figma = [
      '## Trigger Gestures',
      '| Save button | long-press and hold | tap |',
    ].join('\n')
    const draft = '- tap the Save button to save'
    const result = lintGestureShorthand(draft, figma)
    expect(result.warnings).toEqual([{
      line_number: 1,
      ui_element: 'Save button',
      leaked_token: 'tap',
      leaf_text: '- tap the Save button to save',
    }])
  })

  it('does not flag a step that uses the actual gesture wording', () => {
    const figma = '## Trigger Gestures\n| Save button | long-press and hold | tap |'
    const draft = '- long-press and hold the Save button'
    expect(lintGestureShorthand(draft, figma).warnings).toEqual([])
  })
})
