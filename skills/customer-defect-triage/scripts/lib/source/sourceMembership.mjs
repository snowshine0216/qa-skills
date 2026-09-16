export function operationalMemberOf(sourceMembership) {
  return sourceMembership?.legacyFetched === true || sourceMembership?.legacyStale === true
}

export function liveViewMemberOf({
  sourceMembership, noProgress14Days, stale14d, escalated, unscheduled,
} = {}) {
  if (!operationalMemberOf(sourceMembership)) return false
  const legacyNoProgressFlag = noProgress14Days === true || stale14d === true
  return !(legacyNoProgressFlag && escalated !== true && unscheduled !== true)
}

export function sourceMembershipOf({
  issueKey, fetchedMembership, bundleMembership, fetchedKeys, staleKeys,
} = {}) {
  const fromFetch = fetchedMembership?.[issueKey]
  if (fromFetch) {
    return {
      legacyFetched: fromFetch.legacyFetched === true,
      legacyStale: fromFetch.legacyStale === true,
      noProgressCandidate: fromFetch.noProgressCandidate === true,
    }
  }
  if (bundleMembership) {
    return {
      legacyFetched: bundleMembership.legacyFetched === true,
      legacyStale: bundleMembership.legacyStale === true,
      noProgressCandidate: bundleMembership.noProgressCandidate === true,
    }
  }
  return {
    legacyFetched: fetchedKeys?.has(issueKey) === true,
    legacyStale: staleKeys?.has(issueKey) === true,
    noProgressCandidate: false,
  }
}

export function staleKeysFrom({ sourceMembership, staleIssues, issueKeyOf }) {
  const fromMembership = Object.entries(sourceMembership ?? {})
    .filter(([, flags]) => flags?.legacyStale === true)
    .map(([key]) => key)
  const fromIssues = (staleIssues ?? []).map(issueKeyOf).filter(Boolean)
  return new Set([...fromMembership, ...fromIssues])
}

export function isOperationalMember(row) {
  if (typeof row?.operationalMember === 'boolean') return row.operationalMember
  if (row?.sourceMembership) return operationalMemberOf(row.sourceMembership)
  return true
}

export function operationalRowsOf(rows) {
  return (rows ?? []).filter(isOperationalMember)
}

export function isLiveViewMember(row, fallback) {
  if (typeof row?.liveViewMember === 'boolean') return row.liveViewMember
  return fallback(row)
}

export function withSourceMembership(row, context) {
  const sourceMembership = sourceMembershipOf({ issueKey: row.issueKey, ...context })
  return {
    ...row,
    sourceMembership,
    operationalMember: operationalMemberOf(sourceMembership),
    liveViewMember: liveViewMemberOf({
      sourceMembership,
      noProgress14Days: row.noProgress14Days,
      stale14d: row.stale14d,
      escalated: row.membership?.escalated,
      unscheduled: row.membership?.unscheduled,
    }),
  }
}
