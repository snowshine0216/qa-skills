import { describe, expect, it } from 'vitest'
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import liveRoster from '../../../config/live-eligible-roster.json' with { type: 'json' }
import { approveLiveEligibleRoster } from '../../lib/owner/liveRoster.mjs'
import { deriveProcessedBy } from '../../lib/owner/processedBy.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster } from '../../lib/owner/rosterPolicy.mjs'
import { commentEvidence, issueContext, validApproval } from './rosterFixtures.mjs'

const NWANG_ACCOUNT_ID = '5c044c2fd8fae3561c1966c0'
const JIAN_CHEN_ACCOUNT_ID = '557058:1ead6db7-f5db-4ae2-b9f8-648d804b7b02'
const AS_OF = '2026-08-06T00:00:00.000Z'

const nwangComment = () => commentEvidence({
  commentId: 'nwang-bcsa-5391',
  accountId: NWANG_ACCOUNT_ID,
  created: '2026-08-05T05:10:00.000Z',
  issueKey: 'BCSA-5391',
})

const bcsaContext = () => issueContext({ issueKey: 'BCSA-5391', project: 'BCSA' })

const derive = (rosterPolicy) => deriveProcessedBy({
  evidence: [nwangComment()],
  rosterPolicy,
  issueContext: bcsaContext(),
  asOf: AS_OF,
})

describe('deriveProcessedBy live vs sealed roster', () => {
  it('credits an nwang comment on BCSA against the approved live roster', () => {
    const result = derive(approveLiveEligibleRoster(liveRoster))

    expect(result.processedBy.map(({ accountId }) => accountId)).toContain(NWANG_ACCOUNT_ID)
    expect(result.processedBy[0].accountId).toBe(NWANG_ACCOUNT_ID)
    expect(result.processingEvidenceStatus).toBe('complete')
  })

  it('keeps the same nwang BCSA comment empty and complete against the sealed twelve', () => {
    const policy = loadEligibleRoster(roster)
    const result = derive(approveEligibleRoster({
      policy,
      approval: validApproval({ policy, hashRosterPolicy }),
    }))

    expect(result.processedBy).toEqual([])
    expect(result.processingEvidenceStatus).toBe('complete')
  })

  it('ignores a non-roster commenter on BCSA against the approved live roster', () => {
    const result = deriveProcessedBy({
      evidence: [commentEvidence({
        commentId: 'jian-bcsa-5391',
        accountId: JIAN_CHEN_ACCOUNT_ID,
        created: '2026-08-05T05:10:00.000Z',
        issueKey: 'BCSA-5391',
      })],
      rosterPolicy: approveLiveEligibleRoster(liveRoster),
      issueContext: bcsaContext(),
      asOf: AS_OF,
    })

    expect(result.processedBy).toEqual([])
    expect(result.processingEvidenceStatus).toBe('complete')
  })
})
