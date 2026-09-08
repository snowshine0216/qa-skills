import { qualifyGroup } from './bounds.mjs'

function assertFreshHoldout(attempts) {
  const seen = new Map()
  for (const attempt of attempts ?? []) {
    const prior = seen.get(attempt.claimId) ?? []
    if (prior.length > 0 && attempt.freshHoldout !== true) {
      throw new Error(`retest of ${attempt.claimId} requires a fresh holdout`)
    }
    seen.set(attempt.claimId, [...prior, attempt])
  }
}

export function rareClassStatus({ sampleCount, calibrationGroup, design }) {
  const minimum = design?.minimum
  const belowMinimum = minimum != null && (sampleCount == null || sampleCount < minimum)
  if (calibrationGroup == null || belowMinimum) {
    return { auditTargetStatus: 'uncalibrated', bound: null, qualified: false }
  }
  return { auditTargetStatus: 'calibrated', bound: null, qualified: false }
}

function isUncalibratedGroup(group) {
  if (group.calibrationGroup === null) return true
  const minimum = group.design?.minimum
  if (minimum == null) return false
  const sampleCount = group.sampleCount ?? group.outcomes?.length ?? 0
  return sampleCount < minimum
}

function reportGroup(group, k) {
  const n = group.outcomes?.length ?? 0
  if (isUncalibratedGroup(group)) {
    return {
      id: group.id,
      qualified: false,
      bound: null,
      n,
      successes: 0,
      auditTargetStatus: 'uncalibrated',
    }
  }
  return { id: group.id, ...qualifyGroup({ outcomes: group.outcomes, design: group.design, k }) }
}

export function qualifyCampaign({ groups = [], attempts = [] }) {
  assertFreshHoldout(attempts)
  const k = groups.length
  const reports = groups.map((group) => reportGroup(group, k))
  return {
    qualifiedGroupIds: reports.filter((row) => row.qualified).map((row) => row.id),
    reports,
  }
}
