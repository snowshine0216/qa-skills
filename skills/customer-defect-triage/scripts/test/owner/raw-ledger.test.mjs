import { describe, expect, it } from 'vitest'
import { collectCommentAuthorFacts } from '../../lib/comment-author-facts.mjs'
import { canonicalJson } from '../../lib/canonical-json.mjs'
import { sha256 } from '../../lib/sha256.mjs'
import { bodyFree } from '../../lib/owner/bodyFree.mjs'
import { buildRawProcessorLedger } from '../../lib/owner/rawLedger.mjs'
import {
  AS_OF_CUTOFF,
  CANDIDATE_ACCOUNT_IDS,
  CANDIDATE_COMMIT,
  CANDIDATE_TREE,
  REDACTION_PROFILE,
  SANITIZED_HISTORY,
  SOURCE_POLICY,
  SOURCE_REVISION,
  comment,
} from './fixtures.mjs'

const COMMENT_FIELDS = [
  'schemaVersion', 'candidateCommit', 'candidateTree', 'issueKey', 'lifecycleGeneration',
  'commentId', 'commentCreatedAt', 'authorAccountId', 'authorAccountType', 'authorMissingState',
  'evidenceSha256', 'sourceRevision', 'sourcePolicyVersion', 'redactionProfileVersion',
  'asOfCutoff', 'observedAt',
]
const FORBIDDEN_REDUCTION = ['processedBy', 'rosterMatch', 'rostered', 'eligible', 'candidateName']
const commentRows = (ledger) => ledger.filter((row) =>
  row.schemaVersion === 'customer-defect-triage/comment-processor-ledger/v1')
const eventRows = (ledger) => ledger.filter((row) =>
  row.schemaVersion === 'customer-defect-triage/pre-roster-evidence/v1')
const commentHash = (row) => sha256(canonicalJson({
  issueKey: row.issueKey,
  lifecycleGeneration: row.lifecycleGeneration,
  commentId: row.commentId,
  commentCreatedAt: row.commentCreatedAt,
  authorAccountId: row.authorAccountId,
  authorAccountType: row.authorAccountType,
  authorMissingState: row.authorMissingState,
  sourceRevision: row.sourceRevision,
  sourcePolicyVersion: row.sourcePolicyVersion,
  redactionProfileVersion: row.redactionProfileVersion,
  asOfCutoff: row.asOfCutoff,
}))

const byCommentTime = (left, right) => {
  const leftTs = left.commentCreatedAt == null ? Infinity : Date.parse(left.commentCreatedAt)
  const rightTs = right.commentCreatedAt == null ? Infinity : Date.parse(right.commentCreatedAt)
  return leftTs - rightTs || left.commentId.localeCompare(right.commentId)
}

const expectedFacts = () => SANITIZED_HISTORY.issues.flatMap((issue) => collectCommentAuthorFacts({
  sourceRecord: {
    issueKey: issue.issueKey,
    sourceRevision: issue.sourceRevision,
    sourcePolicyVersion: issue.sourcePolicyVersion,
    redactionProfileVersion: issue.redactionProfileVersion,
    comments: issue.comments.filter((item) => !item.created || item.created <= AS_OF_CUTOFF),
  },
  lifecycleGeneration: issue.lifecycleGeneration,
  asOfCutoff: AS_OF_CUTOFF,
  policy: SANITIZED_HISTORY.policy,
})).toSorted(byCommentTime)

describe('buildRawProcessorLedger', () => {
  it('preserves every Stage 2 body-free comment-author fact as a sealed comment row', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    const comments = commentRows(ledger)
    const facts = expectedFacts()
    expect(comments).toHaveLength(facts.length)
    expect(comments).toHaveLength(17)
    expect(comments.map(({ commentId }) => commentId)).toEqual(facts.map(({ commentId }) => commentId))
    expect(comments[0]).toMatchObject({
      schemaVersion: 'customer-defect-triage/comment-processor-ledger/v1',
      candidateCommit: CANDIDATE_COMMIT,
      candidateTree: CANDIDATE_TREE,
      issueKey: 'BCFR-100',
      lifecycleGeneration: 2,
      commentId: 'missing-author',
      authorAccountId: null,
      authorAccountType: null,
      authorMissingState: 'missing',
      asOfCutoff: AS_OF_CUTOFF,
    })
    expect(Object.keys(comments[0]).toSorted()).toEqual([...COMMENT_FIELDS].toSorted())
    expect(comments.filter(({ issueKey }) => issueKey === 'BCDA-10700')).toHaveLength(16)
    expect(comments.find(({ commentId }) => commentId === 'after-cutoff')).toBeUndefined()
    expect(comments.every((row) => row.evidenceSha256 === commentHash(row))).toBe(true)
  })

  it('records assignment, changelog, work, and closure evidence as separate pre-roster rows', () => {
    const events = eventRows(buildRawProcessorLedger(SANITIZED_HISTORY))
    const byKind = Object.fromEntries(events.map((row) => [row.evidenceKind, row]))
    expect(events.map(({ evidenceKind }) => evidenceKind).toSorted()).toEqual([
      'assignment', 'changelog', 'closure', 'work',
    ])
    expect(byKind.assignment).toMatchObject({
      issueKey: 'BCFR-100',
      lifecycleGeneration: 2,
      eventId: 'hist-assign',
      fieldId: 'assignee',
      fromValue: 'old-assignee',
      toValue: CANDIDATE_ACCOUNT_IDS.sxiong,
    })
    expect(byKind.work.eventId).toBe('hist-work')
    expect(byKind.changelog.eventId).toBe('hist-label')
    expect(byKind.closure.eventId).toBe('hist-close')
    expect(events.find(({ eventId }) => eventId === 'hist-late')).toBeUndefined()
    expect(events.every((row) => !Object.hasOwn(row, 'processedBy'))).toBe(true)
  })

  it('drops evening-EDT comments past the as-of cutoff and stores RFC3339 Z instants', () => {
    const ledger = buildRawProcessorLedger({
      ...SANITIZED_HISTORY,
      issues: [{
        issueKey: 'BCVE-1',
        lifecycleGeneration: 1,
        sourceRevision: SOURCE_REVISION,
        sourcePolicyVersion: SOURCE_POLICY,
        redactionProfileVersion: REDACTION_PROFILE,
        comments: [
          comment({
            id: 'kept-est',
            accountId: CANDIDATE_ACCOUNT_IDS.xuyin,
            created: '2026-08-05T19:00:00.000-0500',
          }),
          comment({
            id: 'evening-edt',
            accountId: CANDIDATE_ACCOUNT_IDS.pchen,
            created: '2026-08-05T21:00:00.000-0400',
          }),
        ],
        changelog: [],
      }],
    })
    const comments = commentRows(ledger)

    expect(comments.find(({ commentId }) => commentId === 'evening-edt')).toBeUndefined()
    expect(comments).toEqual([expect.objectContaining({
      commentId: 'kept-est',
      commentCreatedAt: '2026-08-06T00:00:00.000Z',
      observedAt: '2026-08-06T00:00:00.000Z',
    })])
    expect(comments.every((row) => row.commentCreatedAt.endsWith('Z') && row.observedAt.endsWith('Z'))).toBe(true)
  })

  it('does not use a QA Owner shortcut or any roster match before approval', () => {
    const ledger = buildRawProcessorLedger(SANITIZED_HISTORY)
    const serialized = JSON.stringify(ledger)
    expect(ledger.every((row) => FORBIDDEN_REDUCTION.every((key) => !Object.hasOwn(row, key)))).toBe(true)
    expect(serialized).not.toMatch(/customfield_10520|QA Owner|qaOwner/i)
    expect(serialized).not.toMatch(/Old Owner|Hidden Assignee|Sensitive Name|customer body/)
    expect(bodyFree(ledger)).toBe(true)
  })
})
