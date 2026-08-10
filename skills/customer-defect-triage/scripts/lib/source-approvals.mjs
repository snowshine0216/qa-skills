import { createHash } from 'node:crypto'

const normalizedAccountIds = (registry) => {
  const accountIds = registry?.supportActorAccountIds
  if (!Array.isArray(accountIds)) return []
  const normalized = accountIds.filter((accountId) => typeof accountId === 'string' && accountId)
  return normalized.length === accountIds.length && new Set(normalized).size === normalized.length
    ? [...normalized].sort()
    : []
}

export const hashSupportActorRegistry = (registry) => createHash('sha256')
  .update(JSON.stringify({ supportActorAccountIds: normalizedAccountIds(registry) }))
  .digest('hex')

const isValidTimestamp = (value) => typeof value === 'string' &&
  Number.isFinite(Date.parse(value))

const isFreshForCandidate = ({ approval, expectedCandidateCommit, candidateAuthoredAt }) => {
  if (!expectedCandidateCommit) return true
  return approval?.candidateCommit === expectedCandidateCommit &&
    isValidTimestamp(candidateAuthoredAt) && isValidTimestamp(approval?.approvedAt) &&
    Date.parse(approval.approvedAt) >= Date.parse(candidateAuthoredAt)
}

const isApprovedActiveRegistry = ({ registry, approval, registryHash, expectedCandidateCommit, candidateAuthoredAt }) => {
  const accountIds = normalizedAccountIds(registry)
  const active = Array.isArray(approval?.activeAccountIds) ? approval.activeAccountIds : []
  return accountIds.length > 0 && approval?.decision === 'approved' &&
    approval.registryHash === registryHash && approval.approvedBy === 'xuyin' &&
    isValidTimestamp(approval.approvedAt) && active.length === accountIds.length &&
    new Set(active).size === active.length && accountIds.every((accountId) => active.includes(accountId)) &&
    isFreshForCandidate({ approval, expectedCandidateCommit, candidateAuthoredAt })
}

export const validateSupportActorApproval = ({ registry, approval, expectedCandidateCommit, candidateAuthoredAt }) => {
  const registryHash = hashSupportActorRegistry(registry)
  const approved = isApprovedActiveRegistry({ registry, approval, registryHash, expectedCandidateCommit, candidateAuthoredAt })
  return Object.freeze({
    approved,
    activeAccountIds: approved ? [...normalizedAccountIds(registry)] : [],
    registryHash,
    ...(expectedCandidateCommit ? { candidateCommit: approved ? expectedCandidateCommit : null } : {}),
  })
}

export const resolveCaseStatusSemanticDecision = (decision) => Object.freeze({
  fieldName: 'caseStatusCandidate',
  fieldId: decision?.fieldId ?? null,
  fieldBound: decision?.fieldId === 'customfield_10128',
  approved: decision?.decision === 'approved' && decision.fieldId === 'customfield_10128' &&
    decision.fieldName === 'Case Status',
})

export const validateCaseStatusSemanticDecision = ({ decision, expectedCandidateCommit, candidateAuthoredAt }) => {
  const semantic = resolveCaseStatusSemanticDecision(decision)
  const fresh = decision?.candidateCommit === expectedCandidateCommit &&
    isValidTimestamp(decision?.reviewedAt) && isValidTimestamp(candidateAuthoredAt) &&
    Date.parse(decision.reviewedAt) >= Date.parse(candidateAuthoredAt)
  return Object.freeze({ ...semantic, approved: semantic.approved && fresh, fresh })
}
