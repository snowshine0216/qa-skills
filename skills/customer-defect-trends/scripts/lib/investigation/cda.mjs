import { validateCausalProof } from '../../../../customer-defect-analysis/scripts/lib/causation/proof-validation.mjs'

const CAUSAL_STATUS_TO_PROOF = Object.freeze({
  established: 'proven',
  unproven: 'unverified',
  unresolved: 'unverified',
  'proximal-mechanism': 'inconclusive',
})

const mentionsCounterfactual = (errors) =>
  errors.some((error) => String(error).toLowerCase().includes('counterfactual'))

const hasRole = (ledger, role) =>
  (ledger?.candidateChanges ?? []).some((candidate) => candidate?.role === role)

const proofResult = (proofStatus, claimKind = null) => ({
  proofStatus,
  claimKind,
  replay: false,
})

export function consumeCdaProof(ledger, { validate = validateCausalProof } = {}) {
  if (ledger == null) return proofResult('absent')
  const errors = validate(ledger)
  if (mentionsCounterfactual(errors)) return proofResult('failed-counterfactual')
  if (errors.length > 0) return proofResult('unverified')
  if (
    hasRole(ledger, 'introducing')
    && ledger.causalStatus === 'established'
    && ledger.changeStatus === 'proven-regression'
  ) {
    return proofResult('proven', 'introduction')
  }
  return proofResult(CAUSAL_STATUS_TO_PROOF[ledger.causalStatus] ?? 'unverified')
}

const reuseResult = (action, reason = null) => ({ action, replay: false, reason })

const sameComplaint = (left, right) =>
  left?.familyId === right?.familyId && left?.complaintId === right?.complaintId

const sameArtifact = (left, right) =>
  left?.artifactId === right?.artifactId && left?.digest === right?.digest

const hasUnresolvedContradiction = (prior) =>
  prior.unresolvedContradiction === true || (prior.contradiction != null && prior.contradiction !== false)

const referencedDigests = (prior) =>
  prior.evidenceDigests ?? prior.referencedEvidenceDigests ?? []

const evidenceVerifiable = (prior, currentEvidenceDigests) => {
  const current = new Set(currentEvidenceDigests ?? [])
  return referencedDigests(prior).every((digest) => current.has(digest))
}

const occurrenceOf = (scope, occurrenceId) =>
  occurrenceId ?? scope?.occurrenceId ?? null

const isNewScope = ({ prior, artifactScope, complaintScope, occurrenceId }) => {
  const digest = artifactScope?.digest
  const newDigest = digest != null && digest !== prior.artifactScope?.digest
  const currentOccurrence = occurrenceOf(complaintScope, occurrenceId)
  const priorOccurrence = occurrenceOf(prior.complaintScope, prior.occurrenceId)
  return newDigest || (currentOccurrence != null && currentOccurrence !== priorOccurrence)
}

export function decideCdaReuse({
  prior,
  complaintScope,
  artifactScope,
  currentEvidenceDigests,
  proofRulesVersion,
  applicabilityEvidence,
  occurrenceId,
} = {}) {
  if (prior == null) return reuseResult('inapplicable', 'no-prior')
  if (hasUnresolvedContradiction(prior)) return reuseResult('revalidate', 'unresolved-contradiction')
  if (prior.proofRulesVersion !== proofRulesVersion) {
    return reuseResult('revalidate', 'proof-rules-changed')
  }
  if (isNewScope({ prior, artifactScope, complaintScope, occurrenceId }) && applicabilityEvidence !== true) {
    return reuseResult('inapplicable', 'new-scope-needs-applicability')
  }
  if (!sameComplaint(prior.complaintScope, complaintScope) || !sameArtifact(prior.artifactScope, artifactScope)) {
    return reuseResult('inapplicable', 'scope-mismatch')
  }
  if (!evidenceVerifiable(prior, currentEvidenceDigests)) {
    return reuseResult('revalidate', 'evidence-not-verifiable')
  }
  if (prior.proofStatus !== 'proven' && prior.proofStatus !== 'reused') {
    return reuseResult('revalidate', 'unverified')
  }
  return reuseResult('reuse')
}
