import { authoritativeInstant, authoritativeObservation } from './proof-time.mjs'
import { isLosslessTextIdentity } from '../record-identity.mjs'

export const validProofReference = ref => ref != null && typeof ref === 'object' &&
  !Array.isArray(ref) && typeof ref.path === 'string' && ref.path.length > 0 &&
  typeof ref.sha256 === 'string' && /^[a-f0-9]{64}$/.test(ref.sha256)

export function coverageClaimInterval(claim) {
  const start = authoritativeInstant(claim?.window?.start)
  const end = authoritativeInstant(claim?.window?.end)
  return start == null || end == null || start >= end ? null : { start, end }
}

function structuralReason(claim, expected) {
  if (claim == null || typeof claim !== 'object' || Array.isArray(claim)) return 'COVERAGE_CLAIM_INVALID'
  if (claim.stream !== expected.stream) return 'COVERAGE_STREAM_MISMATCH'
  if (claim.populationKey !== expected.populationKey) return 'COVERAGE_POPULATION_MISMATCH'
  if (typeof expected.sourceId !== 'string' || !expected.sourceId.trim() ||
    !isLosslessTextIdentity(expected.sourceId)) return 'SOURCE_IDENTITY_INVALID'
  if (claim.sourceDefinition != null) return 'SOURCE_CAPABILITY_UNPROVEN'
  if (claim.read !== 'complete' || claim.historicalCoverage !== 'complete') return 'COVERAGE_INCOMPLETE'
  return null
}

function intervalReason(claim) {
  const span = coverageClaimInterval(claim)
  if (!span || claim.window.bounds !== '[start,end)' || claim.window.timeZone !== 'Asia/Shanghai') {
    return 'COVERAGE_INTERVAL_INVALID'
  }
  const observed = authoritativeObservation(claim)
  const cutoff = authoritativeInstant(claim.knowledgeCutoff)
  if (observed == null || cutoff == null || span.end > observed || observed > cutoff) {
    return 'COVERAGE_CLOCK_INVALID'
  }
  return null
}

function proofReason(claim) {
  if (!Array.isArray(claim.proofRefs) || !claim.proofRefs.length ||
    claim.proofRefs.some(ref => !validProofReference(ref))) return 'COVERAGE_PROOF_REFS_INVALID'
  if (!Array.isArray(claim.gaps)) return 'COVERAGE_GAPS_INVALID'
  return claim.gaps.length === 0 ? null : 'COVERAGE_GAPS_PRESENT'
}

export function qualifyCoverageClaim(claim, expected) {
  const reason = structuralReason(claim, expected) ?? intervalReason(claim) ?? proofReason(claim)
  return reason == null
    ? { state: 'complete-interval', reason: 'EXHAUSTIVE_INTERVAL_PROVEN' }
    : { state: 'qualified', reason }
}
