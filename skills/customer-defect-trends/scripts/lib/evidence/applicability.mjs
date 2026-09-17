import { sourceIdentityEquals } from './identity.mjs'

export function historicalTime(candidate) {
  const availableAt = candidate?.identity?.availableAt
  return typeof availableAt === 'string' && availableAt.length > 0 ? availableAt : null
}

function uniqueIdentities(identities) {
  return identities.filter((identity, index) => (
    identities.findIndex((other) => sourceIdentityEquals(identity, other)) === index
  ))
}

export function selectApplicableVersion({ candidates = [], cutoffAt }) {
  const cutoff = Date.parse(cutoffAt)
  const dated = candidates.map((candidate) => ({
    candidate,
    time: Date.parse(historicalTime(candidate) ?? ''),
  }))
  const historical = dated.filter((row) => Number.isFinite(row.time) && row.time <= cutoff)
  if (historical.length > 0) {
    const selectedTime = historical.reduce((best, row) => (row.time > best.time ? row : best)).time
    const tied = historical.filter((row) => row.time === selectedTime).map((row) => row.candidate.identity)
    const unique = uniqueIdentities(tied)
    if (unique.length > 1) {
      return {
        status: 'unknown',
        reason: 'conflicting-plan-identities',
        selectedIdentity: null,
        conflictIdentities: unique,
      }
    }
    const selected = historical.find((row) => sourceIdentityEquals(row.candidate.identity, unique[0]))
    return {
      status: 'applicable',
      reason: 'closest-without-postdating',
      selectedIdentity: selected.candidate.identity,
    }
  }
  if (dated.some((row) => Number.isFinite(row.time) && row.time > cutoff)) {
    return { status: 'not-applicable', reason: 'postdates-cutoff', selectedIdentity: null }
  }
  return { status: 'unknown', reason: 'missing-historical-identity', selectedIdentity: null }
}

export function evaluateApplicability({
  identity,
  complaint = {},
  cutoffAt,
  surface = null,
}) {
  if (!identity) {
    return { status: 'unknown', reason: 'missing-historical-identity', selectedIdentity: null }
  }
  const expectedSurface = surface ?? identity.surface ?? null
  const complaintSurface = complaint.surface ?? null
  if (expectedSurface && complaintSurface && expectedSurface !== complaintSurface) {
    return { status: 'not-applicable', reason: 'surface-mismatch', selectedIdentity: null }
  }
  return selectApplicableVersion({
    candidates: [{ identity, createdAt: identity.availableAt }],
    cutoffAt,
  })
}
