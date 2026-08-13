import { describe, expect, it } from 'vitest'
import roster from '../../../config/eligible-roster.json' with { type: 'json' }
import cases from '../fixtures/qe-processing-cases.json' with { type: 'json' }
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import { deriveProcessedBy } from '../../lib/owner/processedBy.mjs'
import { approveEligibleRoster, hashRosterPolicy, loadEligibleRoster } from '../../lib/owner/rosterPolicy.mjs'
import { buildRawProcessorLedger } from '../../lib/owner/rawLedger.mjs'
import { CANDIDATE_ACCOUNT_IDS, SANITIZED_HISTORY } from './fixtures.mjs'
import {
  assignmentEvidence,
  commentEvidence,
  issueContext,
  validApproval,
} from './rosterFixtures.mjs'

const policy = () => loadEligibleRoster(roster)
const rosterPolicy = () => approveEligibleRoster({
  policy: policy(),
  approval: validApproval({ policy: policy(), hashRosterPolicy }),
})

const namedCase = (name) => cases.cases.find((item) => item.name === name)
const derive = ({ comments = [], events = [], context, asOf = cases.asOfCutoff }) => deriveProcessedBy({
  evidence: [...comments, ...events],
  rosterPolicy: rosterPolicy(),
  issueContext: context,
  asOf,
})

const commentsOf = (item) => (item.comments ?? []).map((row) => commentEvidence({
  commentId: row.commentId,
  accountId: row.authorAccountId,
  created: row.commentCreatedAt,
  issueKey: item.issueKey,
  lifecycleGeneration: item.lifecycleGeneration,
}))

describe('deriveProcessedBy', () => {
  it('returns an empty complete array when no roster comment exists', () => {
    const item = namedCase('no-roster-comment')
    const result = derive({
      comments: commentsOf(item),
      context: issueContext({
        issueKey: item.issueKey,
        currentAssignee: item.currentAssignee,
        membershipReason: item.membershipReason,
      }),
    })

    expect(result.processedBy).toEqual([])
    expect(result.processingEvidenceStatus).toBe('complete')
    expect(result.asOfCutoff).toBe(cases.asOfCutoff)
    expect(bodyFree(result)).toBe(true)
  })

  it('adds one roster comment as a distinct processor', () => {
    const item = namedCase('one-roster-comment')
    const result = derive({
      comments: commentsOf(item),
      context: issueContext({ issueKey: item.issueKey }),
    })

    expect(result.processedBy).toHaveLength(1)
    expect(result.processedBy[0]).toMatchObject({
      accountId: CANDIDATE_ACCOUNT_IDS.xuyin,
      firstProcessedAt: '2026-08-05T05:10:00.000Z',
      lastProcessedAt: '2026-08-05T05:10:00.000Z',
      reasons: ['roster_comment'],
      rosterPolicyVersion: rosterPolicy().rosterPolicyVersion,
      rosterPolicyHash: rosterPolicy().rosterPolicyHash,
    })
    expect(result.processedBy[0].evidenceRefs).toEqual([
      expect.objectContaining({ commentId: 'one-xuyin' }),
    ])
    expect(result.processingEvidenceStatus).toBe('complete')
  })

  it('updates the evidence range for repeated same-roster comments without duplicating identity', () => {
    const item = namedCase('repeated-same-roster')
    const result = derive({
      comments: commentsOf(item),
      context: issueContext({ issueKey: item.issueKey }),
    })

    expect(result.processedBy.map(({ accountId }) => accountId)).toEqual([CANDIDATE_ACCOUNT_IDS.xuyin])
    expect(result.processedBy[0]).toMatchObject({
      firstProcessedAt: '2026-08-05T05:10:00.000Z',
      lastProcessedAt: '2026-08-05T05:40:00.000Z',
    })
    expect(result.processedBy[0].evidenceRefs.map(({ commentId }) => commentId)).toEqual([
      'xuyin-first', 'xuyin-again',
    ])
  })

  it('preserves multiple distinct roster comment authors', () => {
    const item = namedCase('multiple-distinct-roster')
    const result = derive({
      comments: commentsOf(item),
      context: issueContext({ issueKey: item.issueKey }),
    })

    expect(result.processedBy.map(({ accountId }) => accountId)).toEqual([
      CANDIDATE_ACCOUNT_IDS.pchen,
      CANDIDATE_ACCOUNT_IDS.xuyin,
    ])
    expect(result.processedBy.every((row) => row.reasons[0] === 'roster_comment')).toBe(true)
    expect(result.processingEvidenceStatus).toBe('complete')
  })

  it('ignores non-roster comments', () => {
    const item = namedCase('non-roster-comment')
    const result = derive({
      comments: commentsOf(item),
      context: issueContext({
        issueKey: item.issueKey,
        currentAssignee: item.currentAssignee,
      }),
    })

    expect(result.processedBy).toEqual([])
    expect(result.processingEvidenceStatus).toBe('complete')
  })

  it('treats missing account IDs as unresolved rather than not processed', () => {
    const item = namedCase('missing-account-id')
    const result = derive({
      comments: commentsOf(item),
      context: issueContext({ issueKey: item.issueKey, currentAssignee: null }),
    })

    expect(result.processedBy).toEqual([])
    expect(result.processingEvidenceStatus).toBe('unresolved')
    expect(result.processedBy.length === 0 && result.processingEvidenceStatus === 'complete').toBe(false)
  })

  it('does not add a processor from assignment alone', () => {
    const item = namedCase('assignment-without-processing')
    const result = derive({
      comments: [],
      events: [assignmentEvidence({ toValue: item.assignmentTo, issueKey: item.issueKey })],
      context: issueContext({
        issueKey: item.issueKey,
        lifecycleGeneration: item.lifecycleGeneration,
        currentAssignee: item.currentAssignee,
      }),
    })

    expect(result.processedBy).toEqual([])
    expect(result.processingEvidenceStatus).toBe('complete')
    expect(JSON.stringify(result)).not.toContain(item.assignmentTo)
  })

  it('keeps differing comment authors and the Jira assignee as separate facts', () => {
    const comments = [
      commentEvidence({
        commentId: 'pchen-note',
        accountId: CANDIDATE_ACCOUNT_IDS.pchen,
        created: '2026-08-05T05:12:00.000Z',
        issueKey: 'BCFR-207',
      }),
    ]
    const result = derive({
      comments,
      events: [assignmentEvidence({
        toValue: CANDIDATE_ACCOUNT_IDS.sxiong,
        issueKey: 'BCFR-207',
        lifecycleGeneration: 1,
      })],
      context: issueContext({
        issueKey: 'BCFR-207',
        currentAssignee: CANDIDATE_ACCOUNT_IDS.sxiong,
      }),
    })

    expect(result.processedBy.map(({ accountId }) => accountId)).toEqual([CANDIDATE_ACCOUNT_IDS.pchen])
    expect(result).not.toHaveProperty('currentAssignee')
    expect(result.processedBy.some((row) => row.accountId === CANDIDATE_ACCOUNT_IDS.sxiong)).toBe(false)
  })

  it('orders processedBy by firstProcessedAt then account ID and deduplicates identity', () => {
    const comments = [
      commentEvidence({
        commentId: 'xuyin-later',
        accountId: CANDIDATE_ACCOUNT_IDS.xuyin,
        created: '2026-08-05T05:30:00.000Z',
        issueKey: 'BCFR-208',
      }),
      commentEvidence({
        commentId: 'yaolli-same-time',
        accountId: CANDIDATE_ACCOUNT_IDS.yaolli,
        created: '2026-08-05T05:10:00.000Z',
        issueKey: 'BCFR-208',
      }),
      commentEvidence({
        commentId: 'pchen-first',
        accountId: CANDIDATE_ACCOUNT_IDS.pchen,
        created: '2026-08-05T05:10:00.000Z',
        issueKey: 'BCFR-208',
      }),
      commentEvidence({
        commentId: 'pchen-again',
        accountId: CANDIDATE_ACCOUNT_IDS.pchen,
        created: '2026-08-05T05:40:00.000Z',
        issueKey: 'BCFR-208',
      }),
    ]
    const result = derive({
      comments,
      context: issueContext({ issueKey: 'BCFR-208' }),
    })

    expect(result.processedBy.map(({ accountId }) => accountId)).toEqual([
      CANDIDATE_ACCOUNT_IDS.pchen,
      CANDIDATE_ACCOUNT_IDS.yaolli,
      CANDIDATE_ACCOUNT_IDS.xuyin,
    ])
    expect(result.processedBy[0].lastProcessedAt).toBe('2026-08-05T05:40:00.000Z')
  })

  it('marks missing restriction inputs unresolved instead of complete empty', () => {
    const item = namedCase('one-roster-comment')
    const missingProject = derive({
      comments: commentsOf(item),
      context: issueContext({ issueKey: item.issueKey, project: undefined }),
    })
    const definiteNo = derive({
      comments: commentsOf(item),
      context: issueContext({ issueKey: item.issueKey, project: 'ZZZZ' }),
    })

    expect(missingProject.processedBy).toEqual([])
    expect(missingProject.processingEvidenceStatus).toBe('unresolved')
    expect(definiteNo.processedBy).toEqual([])
    expect(definiteNo.processingEvidenceStatus).toBe('complete')
  })

  it('uses min and max comment instants independent of encounter order', () => {
    const comments = [
      commentEvidence({
        commentId: 'xuyin-later',
        accountId: CANDIDATE_ACCOUNT_IDS.xuyin,
        created: '2026-08-05T05:40:00.000Z',
        issueKey: 'BCFR-209',
      }),
      commentEvidence({
        commentId: 'xuyin-earlier',
        accountId: CANDIDATE_ACCOUNT_IDS.xuyin,
        created: '2026-08-05T05:10:00.000Z',
        issueKey: 'BCFR-209',
      }),
      commentEvidence({
        commentId: 'pchen-mid',
        accountId: CANDIDATE_ACCOUNT_IDS.pchen,
        created: '2026-08-05T05:20:00.000Z',
        issueKey: 'BCFR-209',
      }),
    ]
    const result = derive({
      comments,
      context: issueContext({ issueKey: 'BCFR-209' }),
    })

    expect(result.processedBy.map(({ accountId }) => accountId)).toEqual([
      CANDIDATE_ACCOUNT_IDS.xuyin,
      CANDIDATE_ACCOUNT_IDS.pchen,
    ])
    expect(result.processedBy[0]).toMatchObject({
      firstProcessedAt: '2026-08-05T05:10:00.000Z',
      lastProcessedAt: '2026-08-05T05:40:00.000Z',
    })
    expect(result.processedBy[0].evidenceRefs.map(({ commentId }) => commentId)).toEqual([
      'xuyin-earlier', 'xuyin-later',
    ])
  })

  it('does not reduce before a valid roster approval', () => {
    expect(() => deriveProcessedBy({
      evidence: commentsOf(namedCase('one-roster-comment')),
      rosterPolicy: policy(),
      issueContext: issueContext(),
      asOf: cases.asOfCutoff,
    })).toThrow(/valid roster approval/i)
  })

  it('keeps BCDA-10700 non-triage while recording eligible roster comment authors', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    const item = namedCase('bcda-10700-non-triage')
    const result = deriveProcessedBy({
      evidence: ledger,
      rosterPolicy: rosterPolicy(),
      issueContext: issueContext({
        issueKey: item.issueKey,
        project: 'BCDA',
        membershipReason: item.membershipReason,
        currentAssignee: item.currentAssignee,
      }),
      asOf: cases.asOfCutoff,
    })

    expect(item.membershipReason).toBe('not_triage_eligible')
    expect(ledger.filter((row) => row.issueKey === 'BCDA-10700')).toHaveLength(16)
    expect(result.processedBy.map(({ accountId }) => accountId).toSorted()).toEqual([
      CANDIDATE_ACCOUNT_IDS.pchen,
      CANDIDATE_ACCOUNT_IDS.xuyin,
    ].toSorted())
    expect(result.processedBy.every((row) => row.reasons.includes('roster_comment'))).toBe(true)
    expect(result.processingEvidenceStatus).toBe('complete')
    expect(result.lifecycleGeneration).toBe(1)
  })
})
