import { describe, expect, it } from 'vitest'
import { lintGestureShorthand } from '../../lib/reviewContracts/qaPlanValidators.mjs'

const figmaWithGestures = `
# Figma metadata

## Trigger Gestures

| ui_element | actual_gesture | misleading_shorthand |
| --- | --- | --- |
| Copy To menu on dashboard tile | hover tile → click vertical 3-dot menu (kebab) → click "Copy To" | right-click |
| Copy Group menu on responsive header | click the overflow icon (kebab button) on the group header → click "Copy Group" | right-click |
`

const figmaWithEmptyGestures = `
# Figma metadata

## Trigger Gestures

_no trigger gestures captured_
`

const figmaWithoutGesturesSection = `
# Figma metadata

## Screenshot Frames
- frame 1
`

describe('lintGestureShorthand', () => {
  it('returns no warnings when figma_metadata is missing', () => {
    const draft = `        - Right-click the Copy To menu on dashboard tile`
    const result = lintGestureShorthand(draft, '')
    expect(result.warnings).toEqual([])
  })

  it('returns no warnings when figma_metadata has _no trigger gestures captured_', () => {
    const draft = `        - Right-click the Copy To menu on dashboard tile`
    const result = lintGestureShorthand(draft, figmaWithEmptyGestures)
    expect(result.warnings).toEqual([])
  })

  it('returns no warnings when figma_metadata has no ## Trigger Gestures section', () => {
    const draft = `        - Right-click the Copy To menu on dashboard tile`
    const result = lintGestureShorthand(draft, figmaWithoutGesturesSection)
    expect(result.warnings).toEqual([])
  })

  it('flags a leaf line that uses misleading_shorthand for a documented ui_element', () => {
    const draft = [
      `# Plan`,
      ``,
      `- EndToEnd`,
      `    * <P1> Copy a selector cross-page`,
      `        - Right-click the Copy To menu on dashboard tile`,
      `            - Click "Copy To"`,
    ].join('\n')

    const result = lintGestureShorthand(draft, figmaWithGestures)
    expect(result.warnings).toHaveLength(1)
    expect(result.warnings[0].ui_element).toBe('Copy To menu on dashboard tile')
    expect(result.warnings[0].leaked_token).toBe('right-click')
    expect(result.warnings[0].line_number).toBe(5)
  })

  it('returns no warnings when the leaf line uses the actual_gesture verbatim', () => {
    const draft = [
      `        - hover tile → click vertical 3-dot menu (kebab) → click "Copy To"`,
    ].join('\n')
    const result = lintGestureShorthand(draft, figmaWithGestures)
    expect(result.warnings).toEqual([])
  })

  it('flags multiple distinct leaks across multiple ui_elements', () => {
    const draft = [
      `        - Right-click the Copy To menu on dashboard tile`,
      `        - Right-click the Copy Group menu on responsive header to open it`,
    ].join('\n')
    const result = lintGestureShorthand(draft, figmaWithGestures)
    expect(result.warnings).toHaveLength(2)
    const elements = result.warnings.map((w) => w.ui_element).sort()
    expect(elements).toEqual([
      'Copy Group menu on responsive header',
      'Copy To menu on dashboard tile',
    ])
  })

  it('matches case-insensitively on both ui_element and misleading_shorthand', () => {
    const draft = `        - right-CLICK the COPY TO MENU ON DASHBOARD TILE`
    const result = lintGestureShorthand(draft, figmaWithGestures)
    expect(result.warnings).toHaveLength(1)
  })
})
