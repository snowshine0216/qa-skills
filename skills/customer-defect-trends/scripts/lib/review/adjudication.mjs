import { sampleWithoutReplacement } from './sampling.mjs'

const sortValue = (value) => {
  if (Array.isArray(value)) return value.map(sortValue)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sortValue(value[key])]))
  }
  return value
}

export const valuesEqual = (left, right) => JSON.stringify(sortValue(left)) === JSON.stringify(sortValue(right))

export function secondReviewCount(n) {
  if (n === 0) return 0
  return Math.max(1, Math.ceil(n * 0.2))
}

export function selectSecondReviews({ groupKeys = [], rng }) {
  return sampleWithoutReplacement([...groupKeys], secondReviewCount(groupKeys.length), rng)
}

export function scoreOriginalProposal({
  originalProposed,
  reviewedValue,
  unresolved,
  eligibilityError,
}) {
  const unresolvedFlag = unresolved === true
  const eligibilityFlag = eligibilityError === true
  if (unresolvedFlag) {
    return {
      originalCorrect: false,
      outcome: 'unresolved',
      unresolved: true,
      eligibilityError: eligibilityFlag,
    }
  }
  const unchanged = valuesEqual(originalProposed, reviewedValue)
  if (eligibilityFlag) {
    return {
      originalCorrect: false,
      outcome: unchanged ? 'accept' : 'correct',
      unresolved: false,
      eligibilityError: true,
    }
  }
  if (unchanged) {
    return {
      originalCorrect: true,
      outcome: 'positive-unchanged',
      unresolved: false,
      eligibilityError: false,
    }
  }
  return {
    originalCorrect: false,
    outcome: 'correct',
    unresolved: false,
    eligibilityError: false,
  }
}

export function reassessCluster({ members = [], sharedEvidenceCorrection }) {
  return members.map((member) => ({
    key: member.key,
    reassess: true,
    state: 'needs_review',
    sharedEvidenceCorrection,
  }))
}
