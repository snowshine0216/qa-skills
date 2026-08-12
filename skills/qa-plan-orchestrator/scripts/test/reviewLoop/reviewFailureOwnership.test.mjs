import { describe, expect, it } from 'vitest'
import {
  decideReviewFailureOwnership,
} from '../../lib/reviewLoop/reviewFailureOwnership.mjs'

const failure = (label, owner, message = 'failed') => ({
  label,
  owner,
  result: { ok: false, failures: [message] },
})

describe('review failure ownership', () => {
  it('uses a refactor-only repair when every failure is draft-owned', () => {
    const result = decideReviewFailureOwnership('phase5a', [
      failure('phase5a executable steps', 'phase5a-refactor'),
      failure('phase5a coverage preservation audit', 'phase5a-refactor'),
    ])

    expect(result.action).toBe('refactor_repair')
    expect(result.findings.every((finding) => finding.owner === 'phase5a-refactor')).toBe(true)
  })

  it('starts the next reviewer round when any reviewer/schema finding is present', () => {
    const result = decideReviewFailureOwnership('phase5a', [
      failure('phase5a executable steps', 'phase5a-refactor'),
      failure('phase5a context coverage audit', 'phase5a-reviewer'),
    ])

    expect(result.action).toBe('next_reviewer_round')
  })

  it('halts without retry when an operator-owned invariant fails', () => {
    const result = decideReviewFailureOwnership('phase5b', [
      failure('phase5b foundation drift', 'operator'),
    ])

    expect(result.action).toBe('operator_halt')
  })

  it('assigns stable finding ids independent of input ordering', () => {
    const first = decideReviewFailureOwnership('phase5b', [
      failure('phase5b executable steps', 'phase5b-refactor', 'missing oracle'),
      failure('phase5b checkpoint delta', 'phase5b-reviewer', 'open blocker'),
    ])
    const second = decideReviewFailureOwnership('phase5b', [
      failure('phase5b checkpoint delta', 'phase5b-reviewer', 'open blocker'),
      failure('phase5b executable steps', 'phase5b-refactor', 'missing oracle'),
    ])

    expect(first.findings.map((row) => row.id).sort()).toEqual(second.findings.map((row) => row.id).sort())
  })

  it('keeps reviewer evidence and immutable ledger failures out of the edit-only repair lane', () => {
    expect(decideReviewFailureOwnership('phase5a', [
      failure('phase5a risk traceability audit', 'phase5a-reviewer', 'review notes section missing'),
    ]).action).toBe('next_reviewer_round')

    expect(decideReviewFailureOwnership('phase5a', [
      failure('phase5a foundation required_analog_gates', 'operator', 'coverage ledger gate is unmapped'),
    ]).action).toBe('operator_halt')
  })
})
