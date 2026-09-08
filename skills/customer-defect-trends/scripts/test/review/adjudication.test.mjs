import { describe, expect, it } from 'vitest'
import {
  reassessCluster,
  scoreOriginalProposal,
  secondReviewCount,
  selectSecondReviews,
} from '../../lib/review/adjudication.mjs'

describe('secondReviewCount', () => {
  it('20% second review rounded up to at least one per nonempty group', () => {
    expect(secondReviewCount(0)).toBe(0)
    expect(secondReviewCount(1)).toBe(1)
    expect(secondReviewCount(4)).toBe(1)
    expect(secondReviewCount(5)).toBe(1)
    expect(secondReviewCount(6)).toBe(2)
  })
})

describe('selectSecondReviews', () => {
  it('returns only keys so the second reviewer cannot see the proposal or first judgment', () => {
    const groupKeys = ['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4', 'BCIN-5']
    const selected = selectSecondReviews({ groupKeys, rng: { unit: () => 0 } })
    expect(selected).toHaveLength(1)
    expect(selected.every((key) => typeof key === 'string')).toBe(true)
    expect(groupKeys).toContain(selected[0])
  })
})

describe('scoreOriginalProposal', () => {
  it('REV-03 Correct prediction accepted without changes → positive-unchanged / originalCorrect true', () => {
    expect(scoreOriginalProposal({
      originalProposed: { rca: 'missed-test' },
      reviewedValue: { rca: 'missed-test' },
    })).toEqual({
      originalCorrect: true,
      outcome: 'positive-unchanged',
      unresolved: false,
      eligibilityError: false,
    })
  })

  it('review-time correction does not make original proposal a success', () => {
    expect(scoreOriginalProposal({
      originalProposed: 'no-test',
      reviewedValue: 'missed-test',
    })).toMatchObject({
      originalCorrect: false,
      outcome: 'correct',
    })
    expect(scoreOriginalProposal({
      originalProposed: 'no-test',
      reviewedValue: 'no-test',
      unresolved: true,
    })).toMatchObject({ originalCorrect: false, outcome: 'unresolved' })
    expect(scoreOriginalProposal({
      originalProposed: 'no-test',
      reviewedValue: 'no-test',
      eligibilityError: true,
    })).toMatchObject({ originalCorrect: false })
  })
})

describe('reassessCluster', () => {
  it('REV-06 Cluster shares an erroneous feature link → reassess members; no blanket approval', () => {
    const members = Object.freeze([
      Object.freeze({ key: 'BCIN-1', state: 'proposed' }),
      Object.freeze({ key: 'BCIN-2', state: 'proposed' }),
    ])
    const result = reassessCluster({
      members,
      sharedEvidenceCorrection: 'feature-link-revoked',
    })
    expect(result.map((row) => row.key)).toEqual(['BCIN-1', 'BCIN-2'])
    expect(result.every((row) => row.reassess === true)).toBe(true)
    expect(result.every((row) => row.state === 'needs_review')).toBe(true)
    expect(result.some((row) => row.state === 'human_accepted' || row.state === 'auto_accepted')).toBe(false)
    expect(members[0].state).toBe('proposed')
  })
})
