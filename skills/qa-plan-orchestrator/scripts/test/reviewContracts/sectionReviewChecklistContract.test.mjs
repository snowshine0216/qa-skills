import { describe, it, expect } from 'vitest'
import { validateSectionReviewChecklist } from '../../lib/reviewContracts/sectionReviewChecklistContract.mjs'

// Focused unit tests for the section-review-checklist contract extracted from
// qaPlanValidators.mjs in Batch 3B (was the 63-line validateSectionReviewChecklist).
// Imported from physical home, not the facade.

describe('validateSectionReviewChecklist', () => {
  it('requires checkpoint coverage for every canonical top layer', () => {
    const result = validateSectionReviewChecklist('')
    expect(result.failures).toContain('Section Review Checklist is missing checkpoint coverage for EndToEnd')
  })

  it('requires a required action on a failed checkpoint', () => {
    const content = '## Section Review Checklist\n| EndToEnd | CP-1 | fail | ev | none |'
    const result = validateSectionReviewChecklist(content)
    expect(result.failures.some((f) => f.includes('must include a required action'))).toBe(true)
  })

  it('pairs a blocking finding with a rewrite request by matching row id', () => {
    const content = [
      '## Blocking Findings',
      '| BF-1 | EndToEnd | issue | why | do the fix |',
      '## Rewrite Requests',
      '| BF-1 | rewrite summary |',
    ].join('\n')
    const result = validateSectionReviewChecklist(content)
    expect(result.failures.some((f) => f.includes('must have a matching rewrite request'))).toBe(false)
  })

  it('flags a blocking finding with no matching rewrite request', () => {
    const content = [
      '## Blocking Findings',
      '| BF-1 | EndToEnd | issue | why | do the fix |',
    ].join('\n')
    const result = validateSectionReviewChecklist(content)
    expect(result.failures.some((f) => f.includes('BF-1 must have a matching rewrite request'))).toBe(true)
  })

  it('rejects a Rewrite Requests table with inconsistent column widths', () => {
    const content = [
      '## Rewrite Requests',
      '| BF-1 | rewrite summary |',
      '| step | section | scenario | required_action | notes |',
    ].join('\n')
    const result = validateSectionReviewChecklist(content)
    expect(result.failures.some((f) => f.includes('inconsistent column widths'))).toBe(true)
  })
})
