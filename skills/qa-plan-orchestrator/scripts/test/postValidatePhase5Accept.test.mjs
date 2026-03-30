import { describe, it, expect } from 'vitest'

// Verify the accept-verdict logic extracted from the validation condition.
// We don't call postValidatePhase5a directly (it requires full FS setup),
// but we unit-test the exact boolean expression used in that function.

function requiresDraftChange(beforeContent, afterContent, deltaContent) {
  // Mirrors the condition in postValidatePhase5a / postValidatePhase5b
  return beforeContent === afterContent && !/^\s*[-*]\s*accept\s*$/mi.test(deltaContent)
}

describe('phase5a/5b draft-change requirement', () => {
  it('requires change when before === after and verdict is not accept', () => {
    expect(requiresDraftChange('draft', 'draft', '## Final Disposition\n- return phase5a')).toBe(true)
  })

  it('does not require change when before === after and verdict is accept', () => {
    expect(requiresDraftChange('draft', 'draft', '## Final Disposition\n- accept')).toBe(false)
  })

  it('does not require change when draft actually changed', () => {
    expect(requiresDraftChange('old draft', 'new draft', '- return phase5a')).toBe(false)
  })

  it('does not require change when draft changed and verdict is accept', () => {
    expect(requiresDraftChange('old', 'new', '- accept')).toBe(false)
  })

  it('requires change when delta contains "unacceptable" but no accept bullet', () => {
    expect(requiresDraftChange('draft', 'draft', '## Final Disposition\nThe draft is unacceptable')).toBe(true)
  })

  it('requires change when delta says "not accept"', () => {
    expect(requiresDraftChange('draft', 'draft', '- return phase5a (acceptance criteria not met)')).toBe(true)
  })
})
