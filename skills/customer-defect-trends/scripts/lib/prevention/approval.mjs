import { digestOf } from '../delivery/digest.mjs'
import { ACTION_SCHEMA_VERSION, SOLE_APPROVER_ROLE } from './schema.mjs'

const SELF_REVIEW_AUDIT = Object.freeze({
  satisfied: false,
  reason: 'self-review-not-independent-audit',
})

const rejected = (reason) => ({ approved: false, reason })

const hasApprovingBasis = (proposal) =>
  proposal?.supportedGap != null || proposal?.hypothesis?.explicit === true

const isSoleApprover = (proposal, approval) =>
  approval?.approverId === SOLE_APPROVER_ROLE
  && (proposal?.owner == null || proposal.owner === SOLE_APPROVER_ROLE)

const bindsProposal = (proposal, approval) =>
  approval?.proposalId === proposal?.proposalId
  && approval?.proposalVersion === proposal?.version
  && approval?.proposalDigest === proposal?.digest
  && approval?.reviewedEvidenceDigest === proposal?.evidenceDigest

const approvalDigestBody = (approval) => ({
  approverId: approval.approverId,
  proposalId: approval.proposalId,
  proposalVersion: approval.proposalVersion,
  proposalDigest: approval.proposalDigest,
  reviewedEvidenceDigest: approval.reviewedEvidenceDigest,
  kind: 'self-review',
  createdAt: approval.createdAt,
})

const recordApproval = (approval) => ({
  ...approval,
  kind: 'self-review',
  digest: digestOf(approvalDigestBody(approval)),
})

export function approveAction({ proposal, approval } = {}) {
  if (!hasApprovingBasis(proposal)) return rejected('gap-or-hypothesis-required')
  if (!isSoleApprover(proposal, approval)) return rejected('sole-approver-required')
  if (!bindsProposal(proposal, approval)) return rejected('proposal-binding-mismatch')
  const recorded = recordApproval(approval)
  return {
    approved: true,
    action: {
      schemaVersion: ACTION_SCHEMA_VERSION,
      actionId: proposal.proposalId,
      ...proposal,
      state: 'approved',
      approval: recorded,
      reviewKind: 'self-review',
      independentAudit: { ...SELF_REVIEW_AUDIT },
      history: [recorded],
    },
  }
}

export function independentAuditStatus(_approvalOrResult) {
  return { ...SELF_REVIEW_AUDIT }
}

const isIndependentReview = (independentReview) =>
  independentReview?.kind === 'independent' && independentReview?.distinctFromApprover === true

export function canQualifyAutomaticField({ independentReview } = {}) {
  if (!isIndependentReview(independentReview)) {
    return { qualified: false, reason: 'self-review-not-independent-audit' }
  }
  return { qualified: false, reason: 'prevention-approval-not-automatic-qualification' }
}

export function executionAuthority({ access } = {}) {
  if (access?.available === true) {
    return { allowed: true, status: 'executable', reason: null }
  }
  return { allowed: false, status: 'recommended', reason: 'authority-unavailable' }
}
