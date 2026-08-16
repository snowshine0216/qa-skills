import { deepFreeze } from '../observation/schema.mjs'

const text = (value) => typeof value === 'string' && value.length > 0
const hash = (value) => /^[a-f0-9]{64}$/.test(value ?? '')
const score = (value) => typeof value === 'number' && Number.isFinite(value)
const invalid = (reason) => deepFreeze({ status: 'invalid', reason, candidates: [] })

const validCandidate = (row) => row && typeof row === 'object' && !Array.isArray(row) &&
  text(row.accountId) && score(row.rawScore) && hash(row.evidenceHash)

const compareCandidates = (left, right) =>
  right.rawScore - left.rawScore || left.accountId.localeCompare(right.accountId)

const toCandidate = (row) => ({
  accountId: row.accountId, rawScore: row.rawScore, evidenceHash: row.evidenceHash,
})

export const rankEligibleCandidates = ({ eligibleAccountIds, scoredOutput } = {}) => {
  if (!Array.isArray(eligibleAccountIds) || !Array.isArray(scoredOutput?.candidates)) {
    return invalid('invalid_structured_output')
  }
  const rows = scoredOutput.candidates
  if (rows.some((row) => row && text(row.accountId) && score(row.rawScore) && !hash(row.evidenceHash))) {
    return invalid('missing_evidence')
  }
  if (rows.some((row) => !validCandidate(row))) return invalid('invalid_structured_output')
  if (rows.some((row) => !eligibleAccountIds.includes(row.accountId))) return invalid('non_roster_output')
  return deepFreeze({
    status: 'valid',
    reason: null,
    candidates: [...rows].sort(compareCandidates).map(toCandidate),
  })
}
