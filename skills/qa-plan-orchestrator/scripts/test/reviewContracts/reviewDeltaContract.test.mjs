import { describe, it, expect } from 'vitest'
import { validateReviewDelta, validateUnresolvedStepHandling } from '../../lib/reviewContracts/reviewDeltaContract.mjs'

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

  it('requires at least one blocking-finding row or an explicit none marker', () => {
    const content = VALID_REVIEW_DELTA.replace('| BF-1 | Old | New | changed | resolved |', '')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain(
      '## Blocking Findings Resolution must contain at least one finding row or explicit none marker.'
    )
  })

  it('flags a blocking finding with a non-terminal status', () => {
    const content = VALID_REVIEW_DELTA.replace('resolved |\n## Advisory', 'open |\n## Advisory')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain('Blocking finding has non-terminal status: open. Expected: resolved or blocked.')
  })

  it('requires at least one advisory-finding row or an explicit none marker', () => {
    const content = VALID_REVIEW_DELTA.replace('| AF-1 | fixed the thing | resolved |', '')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain(
      '## Advisory Findings Resolution must contain at least one row or explicit none marker.'
    )
  })

  it('requires a non-empty resolution-summary for advisory findings', () => {
    const content = VALID_REVIEW_DELTA.replace('| AF-1 | fixed the thing | resolved |', '| AF-1 |  | resolved |')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain('Advisory finding must include a non-empty resolution-summary.')
  })

  it('requires reviewer ID and reason for an advisory bypass-review entry with too few cells', () => {
    const content = VALID_REVIEW_DELTA.replace(
      '| AF-1 | fixed the thing | resolved |',
      '| AF-1 | fixed the thing | bypass-review |'
    )
    const result = validateReviewDelta(content)
    expect(result.failures).toContain('Advisory bypass-review finding must include reviewer ID and reason.')
  })

  it('rejects an inline-reason bypass-review status collapsed into one cell', () => {
    const content = VALID_REVIEW_DELTA.replace(
      '| AF-1 | fixed the thing | resolved |',
      '| AF-1 | fixed the thing | bypass-review — reason: ok |'
    )
    const result = validateReviewDelta(content)
    expect(result.failures).toContain(
      'Advisory bypass-review finding must include reviewer ID and reason in separate cells.'
    )
  })

  it('flags an advisory finding with a non-terminal status', () => {
    const content = VALID_REVIEW_DELTA.replace('| AF-1 | fixed the thing | resolved |', '| AF-1 | fixed the thing | open |')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain(
      'Advisory finding has non-terminal status: open. Expected: resolved, acknowledged, accepted-risk, or bypass-review.'
    )
  })

  it('requires an explicit terminal disposition in the verdict section', () => {
    const content = VALID_REVIEW_DELTA.replace('- accept', '')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain('## Verdict After Refactor must contain an explicit terminal disposition.')
  })

  // hasNonEmptyBullet accepts both "- " and "* " markers, but the verdict
  // parser only recognizes a "- " bullet as the disposition line — a
  // "* "-only verdict section satisfies the former while the latter finds
  // nothing to parse, which is exactly this failure mode.
  it('requires one disposition bullet when the verdict section has only a "* " bullet, not "- "', () => {
    const content = VALID_REVIEW_DELTA.replace('- accept', '* accept')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain('## Verdict After Refactor must contain one disposition bullet.')
  })

  // Only the FIRST "- " bullet under the Verdict heading is parsed as the
  // disposition; a single-token invalid bullet is what makes `invalid`
  // non-empty here (a two-token bullet like "- accept, reject" is one
  // whole (invalid) value, not two — see parseDisposition/qaPlanTextMatching.mjs).
  it('flags an invalid disposition token in the verdict section', () => {
    const content = VALID_REVIEW_DELTA.replace('- accept', '- reject')
    const result = validateReviewDelta(content)
    expect(result.failures).toContain('## Verdict After Refactor has invalid disposition: reject')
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
    expect(result.failures).toContain(
      'Unresolved executability items require linked research artifacts when research was needed.'
    )
  })

  it('does not require linked research artifacts when researchArtifacts is non-empty', () => {
    const review = '## Unresolved Executability Items\n- some open question'
    const draft = 'comment: noted\nnext action: follow up'
    const result = validateUnresolvedStepHandling(review, draft, ['research_executability_1.md'])
    expect(result.failures).not.toContain(
      'Unresolved executability items require linked research artifacts when research was needed.'
    )
  })

  it('flags an unresolved item whose context is not preserved in the draft', () => {
    const review = '## Unresolved Executability Items\n- distinctive unmatched wording here'
    const draft = 'comment: noted\nnext action: follow up\nresearch_executability_1'
    const result = validateUnresolvedStepHandling(review, draft)
    expect(result.failures).toContain(
      'Draft does not preserve unresolved item context: distinctive unmatched wording here'
    )
  })
})
