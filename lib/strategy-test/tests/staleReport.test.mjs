import { describe, it, expect } from 'vitest'
import { buildWarning, STALE_REVIEW_FILE } from '../staleReport.mjs'

describe('buildWarning — invalid stale corrections', () => {
  it('warns when 0 of N candidates promoted', () => {
    const warning = buildWarning({ candidateCount: 3, promotedCount: 0, invalidStaleCount: 0 })
    expect(warning).toContain('0 of 3')
  })

  it('returns undefined when nothing is wrong', () => {
    expect(buildWarning({ candidateCount: 2, promotedCount: 2, invalidStaleCount: 0 })).toBeUndefined()
  })

  it('names the review file so an auditor can find the corrections', () => {
    const warning = buildWarning({
      candidateCount: 1, promotedCount: 1, invalidStaleCount: 1, invalidStaleReasons: ['missing_target'],
    })
    expect(warning).toContain(STALE_REVIEW_FILE)
  })

  // A missing/self/forward target suppresses ONLY the correction record itself
  // (staleCorrections: `suppress = [index]`), so no earlier claim was taken out of play.
  it('says no earlier finding was suppressed when no correction was ambiguous', () => {
    const warning = buildWarning({
      candidateCount: 2,
      promotedCount: 2,
      invalidStaleCount: 2,
      invalidStaleReasons: ['missing_target', 'forward_reference'],
    })
    expect(warning).toMatch(/no earlier finding was suppressed/i)
  })

  // THE BUG: duplicate_target suppresses the correction AND every claimant of the named id
  // (staleCorrections: `suppress = [index, ...targetPositions]`). Telling an auditor that
  // such a correction "suppressed nothing" is factually false — durable findings WERE dropped.
  it('does NOT claim nothing was suppressed when a correction had a duplicate target', () => {
    const warning = buildWarning({
      candidateCount: 2,
      promotedCount: 0,
      invalidStaleCount: 1,
      invalidStaleReasons: ['duplicate_target'],
    })
    expect(warning).not.toMatch(/suppressed nothing/i)
    expect(warning).not.toMatch(/no earlier finding was suppressed/i)
    // and it must say what actually happened
    expect(warning).toMatch(/ambiguous/i)
    expect(warning).toMatch(/suppressed/i)
  })

  // Mixed batch: one ambiguous correction is enough to make the "nothing suppressed"
  // claim false for the batch as a whole.
  it('reports the ambiguous outcome when reasons are mixed', () => {
    const warning = buildWarning({
      candidateCount: 3,
      promotedCount: 1,
      invalidStaleCount: 2,
      invalidStaleReasons: ['missing_target', 'duplicate_target'],
    })
    expect(warning).not.toMatch(/no earlier finding was suppressed/i)
    expect(warning).toMatch(/ambiguous/i)
  })
})
