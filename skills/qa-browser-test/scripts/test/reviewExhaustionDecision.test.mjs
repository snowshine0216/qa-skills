import { describe, it, expect } from 'vitest'
import { decideReviewExhaustion, extractFailingFindings, buildWaiverRecord, hashReviewText } from '../lib/review/reviewExhaustion.mjs'

// Pure decision-helper tests for the `review_exhausted` operator-choice flow
// (ADR 0024 decision 10 / plan D9). review/reviewExhaustionHandlers.mjs wires this helper
// into the actual review loop — reviewExhaustion.test.mjs (subprocess smoke test) exercises
// that real wiring. This file isolates the decision logic itself, in particular proving
// that a deterministic gate violation is never waivable no matter what the operator
// (or a malformed/forged result file) requests.
describe('decideReviewExhaustion', () => {
  it('non-interactive (skipConfirm) always stops, even with no choice on file yet', () => {
    const result = decideReviewExhaustion({ skipConfirm: true, gateOk: true, choice: null })
    expect(result.action).toBe('stop')
  })

  it('non-interactive stops even if a stray choice file claims proceed_at_risk', () => {
    const result = decideReviewExhaustion({ skipConfirm: true, gateOk: true, choice: 'proceed_at_risk' })
    expect(result.action).toBe('stop')
  })

  it('interactive with no choice yet prompts the operator', () => {
    const result = decideReviewExhaustion({ skipConfirm: false, gateOk: true, choice: null })
    expect(result.action).toBe('prompt')
  })

  it('interactive + "retry_batch" grants another batch', () => {
    const result = decideReviewExhaustion({ skipConfirm: false, gateOk: true, choice: 'retry_batch' })
    expect(result.action).toBe('retry_batch')
  })

  it('interactive + "stop" stops', () => {
    const result = decideReviewExhaustion({ skipConfirm: false, gateOk: true, choice: 'stop' })
    expect(result.action).toBe('stop')
  })

  it('interactive + "proceed_at_risk" with a clean deterministic gate proceeds at risk', () => {
    const result = decideReviewExhaustion({ skipConfirm: false, gateOk: true, choice: 'proceed_at_risk' })
    expect(result.action).toBe('proceed_at_risk')
  })

  // The non-waivability pin: a deterministic coverage-gate violation can NEVER be
  // waived, no matter what the operator asks for — this is the load-bearing assertion
  // for ADR 0024 decision 10 ("no waiver can override structural failure").
  it('interactive + "proceed_at_risk" with gate violations present is refused (never waivable)', () => {
    const result = decideReviewExhaustion({ skipConfirm: false, gateOk: false, choice: 'proceed_at_risk' })
    expect(result.action).toBe('stop')
    expect(result.reason).toMatch(/never.*waiv|structural/i)
  })

  it('an unrecognized choice fails closed to stop, not to any form of proceed', () => {
    const result = decideReviewExhaustion({ skipConfirm: false, gateOk: true, choice: 'something_else' })
    expect(result.action).toBe('stop')
  })
})

describe('extractFailingFindings', () => {
  const rubrics = [
    { id: 'iteration_execution_quality', weight: 15 },
    { id: 'mode_projection_quality', weight: 10 },
    { id: 'skip_justification', weight: 15 },
  ]

  it('returns only criteria scoring below 7, with score + finding text', () => {
    const reviewResult = {
      scores: { iteration_execution_quality: 4, mode_projection_quality: 9, skip_justification: 6 },
      findings: { iteration_execution_quality: 'Vague setup steps', skip_justification: 'No reason given' },
    }
    const findings = extractFailingFindings(reviewResult, rubrics)
    expect(findings).toEqual([
      { criterion_id: 'iteration_execution_quality', score: 4, finding: 'Vague setup steps' },
      { criterion_id: 'skip_justification', score: 6, finding: 'No reason given' },
    ])
  })

  it('returns an empty array when reviewResult is null (unparseable output)', () => {
    expect(extractFailingFindings(null, rubrics)).toEqual([])
  })
})

describe('buildWaiverRecord', () => {
  it('builds an audit record with operator, timestamp, findings, and both hashes', () => {
    const record = buildWaiverRecord({
      operator: 'harry',
      findings: [{ criterion_id: 'skip_justification', score: 5, finding: 'thin' }],
      manifestHash: 'abc123',
      reviewHash: 'def456',
      timestamp: '2026-07-15T00:00:00.000Z',
    })
    expect(record).toEqual({
      operator: 'harry',
      timestamp: '2026-07-15T00:00:00.000Z',
      findings: [{ criterion_id: 'skip_justification', score: 5, finding: 'thin' }],
      manifest_hash: 'abc123',
      review_hash: 'def456',
    })
  })

  it('defaults a missing operator to "unknown" rather than dropping the field', () => {
    const record = buildWaiverRecord({ findings: [], manifestHash: null, reviewHash: 'x', timestamp: 't' })
    expect(record.operator).toBe('unknown')
  })
})

describe('hashReviewText', () => {
  it('is deterministic for the same input', () => {
    expect(hashReviewText('hello')).toBe(hashReviewText('hello'))
  })

  it('differs for different input', () => {
    expect(hashReviewText('hello')).not.toBe(hashReviewText('world'))
  })

  it('handles empty/undefined input without throwing', () => {
    expect(() => hashReviewText('')).not.toThrow()
    expect(() => hashReviewText(undefined)).not.toThrow()
  })
})
