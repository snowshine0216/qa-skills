import { classifyChangeRole } from '../delivery/roles.mjs'
import { consumeCdaProof, decideCdaReuse } from './cda.mjs'

const hasCandidateRole = (ledger, role) =>
  (ledger?.candidateChanges ?? []).some((candidate) => candidate?.role === role)

const isProvenIntroduction = (consumed) =>
  consumed.proofStatus === 'proven' && consumed.claimKind === 'introduction'

const isProvenExposing = (consumed, ledger) =>
  consumed.proofStatus === 'proven'
  && !isProvenIntroduction(consumed)
  && hasCandidateRole(ledger, 'exposing-enabling')

const cdaProofForRole = (consumed, ledger) => {
  if (isProvenIntroduction(consumed)) return { status: 'proven', claim: 'introduction' }
  if (isProvenExposing(consumed, ledger)) return { status: 'proven', claim: 'exposing' }
  return {
    status: consumed.proofStatus,
    claim: hasCandidateRole(ledger, 'exposing-enabling') ? 'exposing' : consumed.claimKind,
  }
}

const claimKindOf = ({ finding, consumed, ledger, inheritBlocked }) => {
  if (inheritBlocked) return finding?.claimKind ?? 'association'
  if (isProvenIntroduction(consumed)) return 'introduction'
  if (isProvenExposing(consumed, ledger)) return 'exposing'
  return finding?.claimKind ?? 'association'
}

const canStampReuse = (consumed) =>
  consumed.proofStatus === 'proven' || consumed.proofStatus === 'reused'

function resolveReuse({
  cdaReuse,
  applicabilityEvidence,
  complaintScope,
  artifactScope,
  currentEvidenceDigests,
  proofRulesVersion,
  prior,
  occurrenceId,
}) {
  if (cdaReuse?.action !== 'reuse' && prior == null) return null
  const resolvedPrior = prior ?? cdaReuse?.prior
  if (resolvedPrior == null) return { action: 'inapplicable', replay: false, reason: 'no-prior' }
  return decideCdaReuse({
    prior: resolvedPrior,
    complaintScope: complaintScope ?? cdaReuse?.complaintScope,
    artifactScope: artifactScope ?? cdaReuse?.artifactScope,
    currentEvidenceDigests: currentEvidenceDigests ?? cdaReuse?.currentEvidenceDigests,
    proofRulesVersion: proofRulesVersion ?? cdaReuse?.proofRulesVersion,
    applicabilityEvidence,
    occurrenceId: occurrenceId ?? cdaReuse?.occurrenceId,
  })
}

export function classifyDriverClaim({
  finding,
  ledger,
  linkedChanges,
  cdaReuse,
  applicabilityEvidence,
  complaintScope,
  artifactScope,
  currentEvidenceDigests,
  proofRulesVersion,
  prior,
  occurrenceId,
} = {}) {
  const consumed = consumeCdaProof(ledger)
  const reuseDecision = resolveReuse({
    cdaReuse,
    applicabilityEvidence,
    complaintScope,
    artifactScope,
    currentEvidenceDigests,
    proofRulesVersion,
    prior,
    occurrenceId,
  })
  const inheritBlocked = reuseDecision != null && reuseDecision.action !== 'reuse'
    && (reuseDecision.reason === 'new-scope-needs-applicability'
      || reuseDecision.reason === 'scope-mismatch')
  const classified = classifyChangeRole({
    linkedChanges,
    cdaProof: inheritBlocked ? { status: consumed.proofStatus } : cdaProofForRole(consumed, ledger),
  })
  const reasons = classified.reason == null ? [] : [classified.reason]
  const reused = reuseDecision?.action === 'reuse' && canStampReuse(consumed)
  const proofStatus = reused
    ? 'reused'
    : (inheritBlocked && consumed.proofStatus === 'proven' ? 'unverified' : consumed.proofStatus)
  return {
    claimKind: claimKindOf({ finding, consumed, ledger, inheritBlocked }),
    role: classified.role,
    proofStatus,
    replay: false,
    reasons,
  }
}
