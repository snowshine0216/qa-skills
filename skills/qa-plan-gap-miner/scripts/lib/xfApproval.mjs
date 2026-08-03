import { createHash } from 'node:crypto'
import { parse, serialize } from '../../../strategy-knowledge/scripts/lib/article-schema/articleFrontmatter.mjs'

const digest = value => `sha256:${createHash('sha256').update(JSON.stringify(value)).digest('hex')}`

const eventPayload = event => ({
  proposal_id: event.proposal_id,
  proposal_digest: event.proposal_digest,
  decision: event.decision,
  reviewer: event.reviewer,
  created_at: event.created_at,
})

export function createXfApprovalEvent(proposal, { reviewer, createdAt = new Date().toISOString() }) {
  const payload = {
    proposal_id: proposal.proposal_id,
    proposal_digest: proposal.proposal_digest,
    decision: 'approve',
    reviewer: String(reviewer ?? '').trim(),
    created_at: createdAt,
  }
  const eventDigest = digest(payload)
  return { ...payload, event_id: `xf-approval:${eventDigest}`, event_digest: eventDigest }
}

export function approveXfProposal(proposal, event) {
  if (proposal?.owner !== 'qa-plan-gap-miner') throw new Error('qa-plan-gap-miner owner is required')
  if (proposal?.article?.type !== 'cross_functional') throw new Error('cross-functional article is required')
  if (event?.decision !== 'approve') throw new Error('a separate approval event is required')
  if (!String(event?.reviewer ?? '').trim()) throw new Error('approval reviewer is required')
  if (event.proposal_id !== proposal.proposal_id || event.proposal_digest !== proposal.proposal_digest) {
    throw new Error('approval digest does not match the reviewed proposal')
  }
  if (event.event_digest !== digest(eventPayload(event))) throw new Error('approval event digest is invalid')
  const { frontmatter, body } = parse(proposal.article.markdown)
  const approvedFrontmatter = {
    ...frontmatter,
    status: 'reviewed',
    owner: 'qa-plan-gap-miner',
    semantic_digest: proposal.semantic_digest,
    approval_event_id: event.event_id,
  }
  return {
    ...proposal.article,
    ...approvedFrontmatter,
    markdown: serialize(approvedFrontmatter, body),
  }
}
