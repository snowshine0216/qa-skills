export function historicalTime(candidate) {
  const availableAt = candidate?.identity?.availableAt
  if (typeof availableAt === 'string' && availableAt.length > 0) return availableAt
  if (typeof candidate?.createdAt === 'string' && candidate.createdAt.length > 0) {
    return candidate.createdAt
  }
  return null
}

export function selectApplicableVersion({ candidates = [], cutoffAt }) {
  const cutoff = Date.parse(cutoffAt)
  const dated = candidates.map((candidate) => ({
    candidate,
    time: Date.parse(historicalTime(candidate) ?? ''),
  }))
  const historical = dated.filter((row) => Number.isFinite(row.time) && row.time <= cutoff)
  if (historical.length > 0) {
    const selected = historical.reduce((best, row) => (row.time > best.time ? row : best))
    return {
      status: 'applicable',
      reason: 'closest-without-postdating',
      selectedIdentity: selected.candidate.identity,
    }
  }
  const postdates = dated.some((row) => Number.isFinite(row.time) && row.time > cutoff)
  if (postdates) {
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
