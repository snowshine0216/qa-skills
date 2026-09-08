import { SOLE_APPROVER_ROLE } from './schema.mjs'

const rejected = (reason) => ({ accepted: false, reason, publishKnowledge: false })

const articleTypeOf = (record) => record?.article?.type

const approvalOf = (record) => record?.approval

export function readApprovedProposal(record) {
  if (record?.owner !== 'qa-plan-gap-miner') return rejected('gap-miner-owner-required')
  const articleType = articleTypeOf(record)
  if (articleType != null && articleType !== 'cross_functional') {
    return rejected('cross-functional-article-required')
  }
  const approval = approvalOf(record)
  if (record.status === 'draft' || approval?.decision !== 'approve') {
    return rejected('not-approved')
  }
  if (approval.proposal_digest !== record.proposal_digest || approval.proposal_id !== record.proposal_id) {
    return rejected('proposal-binding-mismatch')
  }
  return {
    accepted: true,
    publishKnowledge: false,
    source: 'gap-miner',
    proposal: {
      proposalId: record.proposal_id,
      version: record.semantic_digest ?? record.proposal_digest,
      digest: record.proposal_digest,
      evidenceDigest: record.evidenceDigest ?? record.proposal_digest,
      actionType: record.actionType ?? null,
      supportedGap: record.supportedGap ?? null,
      hypothesis: record.hypothesis ?? null,
      scope: record.scope ?? {},
      intendedCheck: record.intendedCheck ?? null,
      owner: SOLE_APPROVER_ROLE,
      gapMiner: {
        owner: 'qa-plan-gap-miner',
        approvalEventId: approval.event_id,
        reviewer: approval.reviewer,
        status: record.status,
      },
    },
  }
}
