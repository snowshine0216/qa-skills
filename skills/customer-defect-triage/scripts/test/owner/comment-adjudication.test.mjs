import { describe, expect, it } from 'vitest'
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import { projectCommentAdjudications } from '../../lib/owner/commentAdjudication.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster } from '../../lib/owner/rosterPolicy.mjs'
import { CANDIDATE_ACCOUNT_IDS } from './fixtures.mjs'
import { commentEvidence, validApproval } from './rosterFixtures.mjs'

const rosterPolicy = () => approveEligibleRoster({
  policy: loadEligibleRoster(roster),
  approval: validApproval({ policy: loadEligibleRoster(roster), hashRosterPolicy }),
})

const commentIdentity = (row) => `${row.issueKey}:${row.lifecycleGeneration}:${row.commentId}`

const sixteenCommentLedger = (accountId) => Array.from({ length: 16 }, (_, index) => commentEvidence({
  commentId: `bcda-${index + 1}`,
  accountId,
  created: `2026-08-05T05:${String(index + 1).padStart(2, '0')}:00.000Z`,
  issueKey: 'BCDA-10700',
}))

describe('projectCommentAdjudications', () => {
  it('emits one comment record per BCDA-10700 ledger row for an eligible author', () => {
    const accountId = CANDIDATE_ACCOUNT_IDS.xuyin
    const ledger = sixteenCommentLedger(accountId)
    const records = projectCommentAdjudications({
      ledger,
      roster: rosterPolicy(),
      reviewer: 'xuyin',
    })

    expect(records).toHaveLength(16)
    expect(records.map(commentIdentity)).toEqual(ledger.map(commentIdentity))
    expect(records.every((row) => row.processedBy.length === 1 && row.processedBy[0] === accountId)).toBe(true)
    expect(records.some((row) =>
      row.included && row.processedBy.length > 0 && row.disposition === 'decided')).toBe(true)
  })
})
