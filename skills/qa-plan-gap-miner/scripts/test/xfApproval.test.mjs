import { describe, expect, it } from 'vitest'
import fixture from './fixtures/comparison/approved-generalizable.json' with { type: 'json' }
import { promotePlanComparison } from '../lib/comparisonPromotion.mjs'
import { approveXfProposal, createXfApprovalEvent } from '../lib/xfApproval.mjs'
import { projectXfReservoirArticle } from '../../../strategy-knowledge/scripts/lib/xf-reservoir/xfReservoirProjection.mjs'

describe('cross-functional approval ownership', () => {
  it('requires a separate digest-bound reviewer event and yields a valid reviewed projection', () => {
    const proposal = promotePlanComparison(fixture).proposals[0]
    const event = createXfApprovalEvent(proposal, { reviewer: 'xf-owner', createdAt: '2026-08-03T01:00:00Z' })
    const article = approveXfProposal(proposal, event)
    const projected = projectXfReservoirArticle({
      slug: article.pattern_id,
      title: article.title,
      type: article.type,
      status: article.status,
      body: article.markdown,
    })

    expect(event).toMatchObject({ decision: 'approve', proposal_id: proposal.proposal_id, proposal_digest: proposal.proposal_digest })
    expect(article.status).toBe('reviewed')
    expect(article.owner).toBe('qa-plan-gap-miner')
    expect(projected.error).toBeNull()
    expect(projected.entry.status).toBe('reviewed')
  })

  it('rejects stale digests, anonymous reviewers, and wrong owners', () => {
    const proposal = promotePlanComparison(fixture).proposals[0]
    const event = createXfApprovalEvent(proposal, { reviewer: 'xf-owner' })
    expect(() => approveXfProposal(proposal, { ...event, proposal_digest: 'sha256:stale' })).toThrow('digest')
    expect(() => approveXfProposal(proposal, { ...event, reviewer: '' })).toThrow('reviewer')
    expect(() => approveXfProposal({ ...proposal, owner: 'strategy-knowledge' }, event)).toThrow('owner')
  })
})
