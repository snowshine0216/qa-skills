import { describe, expect, it } from 'vitest'
import { digestOf } from '../../lib/delivery/digest.mjs'
import {
  approveAction,
  canQualifyAutomaticField,
  executionAuthority,
  independentAuditStatus,
} from '../../lib/prevention/approval.mjs'
import { ACTION_SCHEMA_VERSION, SOLE_APPROVER_ROLE } from '../../lib/prevention/schema.mjs'
import { approvalInput, trendsProposal } from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)

describe('approveAction', () => {
  it('QNT-14 Sole-user approval binds exact proposal/version/evidence; self-review cannot satisfy independent automatic-field qualification', () => {
    const proposal = trendsProposal()
    const approval = approvalInput(proposal)
    const proposalBefore = snapshot(proposal)
    const approvalBefore = snapshot(approval)

    const result = approveAction({ proposal, approval })
    const recordedApproval = {
      ...approval,
      kind: 'self-review',
      digest: digestOf({
        approverId: approval.approverId,
        proposalId: approval.proposalId,
        proposalVersion: approval.proposalVersion,
        proposalDigest: approval.proposalDigest,
        reviewedEvidenceDigest: approval.reviewedEvidenceDigest,
        kind: 'self-review',
        createdAt: approval.createdAt,
      }),
    }
    expect(result.approved).toBe(true)
    expect(result.action).toMatchObject({
      schemaVersion: ACTION_SCHEMA_VERSION,
      actionId: proposal.proposalId,
      proposalId: proposal.proposalId,
      version: proposal.version,
      digest: proposal.digest,
      evidenceDigest: proposal.evidenceDigest,
      owner: SOLE_APPROVER_ROLE,
      state: 'approved',
      reviewKind: 'self-review',
      independentAudit: {
        satisfied: false,
        reason: 'self-review-not-independent-audit',
      },
    })
    expect(result.action.approval).toEqual(recordedApproval)
    expect(result.action.history).toEqual([recordedApproval])

    expect(approveAction({
      proposal,
      approval: approvalInput(proposal, { proposalDigest: 'other-digest' }),
    })).toEqual({ approved: false, reason: 'proposal-binding-mismatch' })
    expect(approveAction({
      proposal,
      approval: approvalInput(proposal, { proposalVersion: 'v-other' }),
    })).toEqual({ approved: false, reason: 'proposal-binding-mismatch' })
    expect(approveAction({
      proposal,
      approval: approvalInput(proposal, { reviewedEvidenceDigest: 'other-evidence' }),
    })).toEqual({ approved: false, reason: 'proposal-binding-mismatch' })
    expect(approveAction({
      proposal,
      approval: approvalInput(proposal, { proposalId: 'other-proposal' }),
    })).toEqual({ approved: false, reason: 'proposal-binding-mismatch' })

    expect(approveAction({
      proposal,
      approval: approvalInput(proposal, { approverId: 'other-owner' }),
    })).toEqual({ approved: false, reason: 'sole-approver-required' })

    const missingBasis = trendsProposal({ supportedGap: null, hypothesis: null })
    expect(approveAction({
      proposal: missingBasis,
      approval: approvalInput(missingBasis),
    })).toEqual({ approved: false, reason: 'gap-or-hypothesis-required' })

    const explicitHypothesis = trendsProposal({
      supportedGap: null,
      hypothesis: { id: 'hyp-1', explicit: true },
    })
    const hypothesisBefore = snapshot(explicitHypothesis)
    const hypothesized = approveAction({
      proposal: explicitHypothesis,
      approval: approvalInput(explicitHypothesis),
    })
    expect(hypothesized.approved).toBe(true)
    expect(hypothesized.action.hypothesis).toEqual({ id: 'hyp-1', explicit: true })
    expect(hypothesized.action.hypothesis.proven).toBeUndefined()
    expect(snapshot(explicitHypothesis)).toBe(hypothesisBefore)

    expect(independentAuditStatus(result)).toEqual({
      satisfied: false,
      reason: 'self-review-not-independent-audit',
    })
    expect(independentAuditStatus(result.action.approval)).toEqual({
      satisfied: false,
      reason: 'self-review-not-independent-audit',
    })

    expect(canQualifyAutomaticField({ approval: result.action.approval })).toEqual({
      qualified: false,
      reason: 'self-review-not-independent-audit',
    })
    expect(canQualifyAutomaticField({
      approval: result.action.approval,
      independentReview: { kind: 'independent', distinctFromApprover: true },
    })).toEqual({
      qualified: false,
      reason: 'prevention-approval-not-automatic-qualification',
    })

    const claimedIndependent = approveAction({
      proposal,
      approval: approvalInput(proposal, { kind: 'independent' }),
    })
    expect(claimedIndependent.approved).toBe(true)
    expect(claimedIndependent.action.reviewKind).toBe('self-review')
    expect(claimedIndependent.action.approval.kind).toBe('self-review')
    expect(claimedIndependent.action.independentAudit).toEqual({
      satisfied: false,
      reason: 'self-review-not-independent-audit',
    })

    expect(executionAuthority({ action: result.action })).toEqual({
      allowed: false,
      status: 'recommended',
      reason: 'authority-unavailable',
    })
    expect(executionAuthority({
      action: result.action,
      access: { available: true },
    })).toEqual({
      allowed: true,
      status: 'executable',
      reason: null,
    })

    expect(snapshot(proposal)).toBe(proposalBefore)
    expect(snapshot(approval)).toBe(approvalBefore)
  })
})
