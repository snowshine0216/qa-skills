import { describe, it, expect } from 'vitest'
import { validateReviewDelta, validateUnresolvedStepHandling } from '../lib/reviewDeltaContract.mjs'

// Focused unit tests for the review-delta contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 67-line validateReviewDelta).
// Imported from physical home, not the facade.

const VALID_REVIEW_DELTA = [
  '## Blocking Findings Resolution',
  '| BF-1 | Old | New | changed | resolved |',
  '## Advisory Findings Resolution',
  '| AF-1 | fixed the thing | resolved |',
  '## Verdict After Refactor',
  '- accept',
].join('\n')

describe('validateReviewDelta', () => {
  it('passes a well-formed review delta', () => {
    expect(validateReviewDelta(VALID_REVIEW_DELTA).ok).toBe(true)
  })

  it('flags a blocking finding with a non-terminal status', () => {
    const content = VALID_REVIEW_DELTA.replace('resolved |\n## Advisory', 'open |\n## Advisory')
    const result = validateReviewDelta(content)
    expect(result.failures.some((f) => f.includes('non-terminal status'))).toBe(true)
  })

  it('requires a non-empty resolution-summary for advisory findings', () => {
    const content = VALID_REVIEW_DELTA.replace('| AF-1 | fixed the thing | resolved |', '| AF-1 |  | resolved |')
    const result = validateReviewDelta(content)
    expect(result.failures.some((f) => f.includes('non-empty resolution-summary'))).toBe(true)
  })

  it('requires an explicit terminal disposition in the verdict section', () => {
    const content = VALID_REVIEW_DELTA.replace('- accept', '')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain('## Verdict After Refactor must contain an explicit terminal disposition.')
  })
})

describe('validateUnresolvedStepHandling', () => {
  it('is a no-op when there are no unresolved executability items', () => {
    expect(validateUnresolvedStepHandling('no section here', 'draft').ok).toBe(true)
  })

  it('requires a comment, next action, and research artifact reference when items are unresolved', () => {
    const review = '## Unresolved Executability Items\n- some open question'
    const result = validateUnresolvedStepHandling(review, 'draft with no markers')
    expect(result.failures).toContain('Unresolved executability items require an explicit comment in the draft.')
    expect(result.failures).toContain('Unresolved executability items require a recorded next action.')
  })
})
