import { describe, it, expect } from 'vitest'
import { validateQualityDelta, extractRewriteSourceFragments } from '../../lib/reviewContracts/qualityDeltaContract.mjs'

// Focused unit tests for the quality-delta contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 74-line validateQualityDelta).
// Imported from physical home, not the facade.

describe('extractRewriteSourceFragments', () => {
  it('extracts the source fragment before an arrow separator', () => {
    expect(extractRewriteSourceFragments('"Old wording" → "New wording"')).toEqual(['Old wording'])
  })

  it('extracts the last quoted string when there is no arrow', () => {
    expect(extractRewriteSourceFragments('Applied rewrite to "X"')).toEqual(['X'])
  })
})

describe('validateQualityDelta', () => {
  const VALID = [
    '## Final Layer Audit', '- ok',
    '## Few-Shot Rewrite Applications', '- ok',
    '## Verdict', '- accept',
  ].join('\n')

  it('requires all three sections', () => {
    const result = validateQualityDelta('')
    expect(result.failures).toContain('Final Layer Audit is required.')
    expect(result.failures).toContain('Few-Shot Rewrite Applications are required.')
    expect(result.failures).toContain('Verdict is required.')
  })

  it('passes a well-formed quality delta with no diff check requested', () => {
    expect(validateQualityDelta(VALID).ok).toBe(true)
  })

  it('hard-fails accept when before/after drafts are identical', () => {
    const result = validateQualityDelta(VALID, { beforeContent: 'same', afterContent: 'same' })
    expect(result.failures.some((f) => f.includes('before/after drafts are identical'))).toBe(true)
  })

  it('blocks accept when a claimed rewrite fragment is unchanged in both drafts', () => {
    const content = [
      '## Final Layer Audit', '- ok',
      '## Few-Shot Rewrite Applications', '- "unchanged text" → "new text"',
      '## Verdict', '- accept',
    ].join('\n')
    const result = validateQualityDelta(content, { beforeContent: 'has unchanged text here', afterContent: 'still has unchanged text here' })
    expect(result.failures.some((f) => f.includes('blocks accept'))).toBe(true)
  })
})
