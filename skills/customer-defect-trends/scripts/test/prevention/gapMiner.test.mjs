import { describe, expect, it } from 'vitest'
import { readApprovedProposal } from '../../lib/prevention/gapMiner.mjs'
import { SOLE_APPROVER_ROLE } from '../../lib/prevention/schema.mjs'
import {
  EVIDENCE_DIGEST,
  PROPOSAL_DIGEST,
  PROPOSAL_ID,
  SEMANTIC_DIGEST,
  gapMinerRecord,
} from './fixtures/proposal.mjs'

const snapshot = (value) => JSON.stringify(value)

describe('readApprovedProposal', () => {
  it('maps a reviewed Gap-miner cross-functional proposal with matching approval digest to a Trends proposal owned by pilot-owner', () => {
    const record = gapMinerRecord()
    const before = snapshot(record)
    const result = readApprovedProposal(record)
    expect(result).toEqual({
      accepted: true,
      publishKnowledge: false,
      source: 'gap-miner',
      proposal: {
        proposalId: PROPOSAL_ID,
        version: SEMANTIC_DIGEST,
        digest: PROPOSAL_DIGEST,
        evidenceDigest: EVIDENCE_DIGEST,
        actionType: 'detection',
        supportedGap: { id: 'gap-1', kind: 'detection' },
        hypothesis: null,
        scope: { artifacts: ['lib-a'] },
        intendedCheck: { checkId: 'chk-1', kind: 'detection-replay' },
        owner: SOLE_APPROVER_ROLE,
        gapMiner: {
          owner: 'qa-plan-gap-miner',
          approvalEventId: 'evt-approve-1',
          reviewer: 'gap-reviewer',
          status: 'reviewed',
        },
      },
    })
    expect(result.proposal.owner).toBe('pilot-owner')
    expect(result.source).toBe('gap-miner')
    expect(result.publishKnowledge).toBe(false)
    expect(snapshot(result)).not.toMatch(/"publishKnowledge":true/)
    expect(snapshot(record)).toBe(before)
  })

  it('rejects draft or missing approve events as not-approved', () => {
    const draft = gapMinerRecord({ status: 'draft' })
    const draftBefore = snapshot(draft)
    expect(readApprovedProposal(draft)).toEqual({
      accepted: false,
      reason: 'not-approved',
      publishKnowledge: false,
    })
    expect(snapshot(draft)).toBe(draftBefore)

    const missing = gapMinerRecord({ approval: null })
    expect(readApprovedProposal(missing)).toEqual({
      accepted: false,
      reason: 'not-approved',
      publishKnowledge: false,
    })

    const rejected = gapMinerRecord({
      approval: {
        event_id: 'evt-reject-1',
        decision: 'reject',
        reviewer: 'gap-reviewer',
        proposal_id: PROPOSAL_ID,
        proposal_digest: PROPOSAL_DIGEST,
      },
    })
    expect(readApprovedProposal(rejected)).toEqual({
      accepted: false,
      reason: 'not-approved',
      publishKnowledge: false,
    })
  })

  it('requires owner qa-plan-gap-miner', () => {
    const record = gapMinerRecord({ owner: 'other-team' })
    const before = snapshot(record)
    expect(readApprovedProposal(record)).toEqual({
      accepted: false,
      reason: 'gap-miner-owner-required',
      publishKnowledge: false,
    })
    expect(snapshot(record)).toBe(before)
  })

  it('rejects approval digest or id mismatch as proposal-binding-mismatch', () => {
    const digestMismatch = gapMinerRecord({
      approval: {
        event_id: 'evt-approve-1',
        decision: 'approve',
        reviewer: 'gap-reviewer',
        proposal_id: PROPOSAL_ID,
        proposal_digest: 'other-digest',
      },
    })
    expect(readApprovedProposal(digestMismatch)).toEqual({
      accepted: false,
      reason: 'proposal-binding-mismatch',
      publishKnowledge: false,
    })

    const idMismatch = gapMinerRecord({
      approval: {
        event_id: 'evt-approve-1',
        decision: 'approve',
        reviewer: 'gap-reviewer',
        proposal_id: 'other-proposal',
        proposal_digest: PROPOSAL_DIGEST,
      },
    })
    expect(readApprovedProposal(idMismatch)).toEqual({
      accepted: false,
      reason: 'proposal-binding-mismatch',
      publishKnowledge: false,
    })
  })

  it('requires a cross_functional article when type is present', () => {
    const record = gapMinerRecord({
      article: { type: 'single_team', pattern_id: 'pattern-1' },
    })
    const before = snapshot(record)
    expect(readApprovedProposal(record)).toEqual({
      accepted: false,
      reason: 'cross-functional-article-required',
      publishKnowledge: false,
    })
    expect(snapshot(record)).toBe(before)
  })

  it('does not mutate the record and never implies knowledge publication', () => {
    const record = gapMinerRecord({ article: { pattern_id: 'pattern-1' } })
    const before = snapshot(record)
    const result = readApprovedProposal(record)
    expect(result.accepted).toBe(true)
    expect(result.publishKnowledge).toBe(false)
    expect(snapshot(result)).not.toMatch(/"publishKnowledge":true/)
    expect(snapshot(record)).toBe(before)
  })
})
