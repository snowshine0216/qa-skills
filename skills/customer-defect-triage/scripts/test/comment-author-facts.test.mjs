import { describe, expect, it } from 'vitest'
import policy from '../../config/comment-author-policy.json' with { type: 'json' }
import { collectCommentAuthorFacts } from '../lib/comment-author-facts.mjs'

const sourceRecord = (comments) => ({
  schemaVersion: 'customer-defect-triage/source-record/v2',
  issueKey: 'BCDA-10700',
  sourceRevision: '2026-08-05T06:00:00.000Z',
  sourcePolicyVersion: 'customer-defect-source-v2',
  redactionProfileVersion: 'customer-defect-redaction-v2',
  membershipReason: 'not_triage_eligible',
  comments,
})

const comment = ({ id, accountId, accountType, created, displayName = 'Sensitive Name' }) => ({
  id,
  author: { accountId, accountType, displayName, emailAddress: 'sensitive@example.test', avatarUrls: { x: 'avatar' } },
  created,
  updated: created,
  bodyText: 'customer body must not survive',
})

const collect = (record) => collectCommentAuthorFacts({
  sourceRecord: record,
  lifecycleGeneration: 1,
  asOfCutoff: '2026-08-06T00:00:00.000Z',
  policy,
})

describe('collectCommentAuthorFacts', () => {
  it('preserves only body-free author provenance in chronological order', () => {
    const facts = collect(sourceRecord([
      comment({ id: 'later', accountId: 'person-1', accountType: 'atlassian', created: '2026-08-05T05:02:00.000Z' }),
      comment({ id: 'first', accountId: 'gamma-account', accountType: 'app', created: '2026-08-05T05:01:00.000Z' }),
    ]))

    expect(facts).toEqual([
      {
        schemaVersion: 'customer-defect-triage/comment-author-fact/v1',
        issueKey: 'BCDA-10700', lifecycleGeneration: 1,
        commentId: 'first', commentCreatedAt: '2026-08-05T05:01:00.000Z',
        commentUpdatedAt: '2026-08-05T05:01:00.000Z',
        sourceKind: 'jira_comment',
        authorAccountId: 'gamma-account', authorAccountType: 'app',
        identityStatus: 'present', authorKind: 'unknown',
        sourceRevision: '2026-08-05T06:00:00.000Z',
        sourcePolicyVersion: 'customer-defect-source-v2',
        redactionProfileVersion: 'customer-defect-redaction-v2',
        asOfCutoff: '2026-08-06T00:00:00.000Z',
        derivationReason: 'comment_author_observed',
      },
      expect.objectContaining({ commentId: 'later', authorKind: 'human' }),
    ])
    expect(JSON.stringify(facts)).not.toMatch(/body|Sensitive|email|avatar/i)
  })

  it('represents a missing account ID without copying identity metadata', () => {
    const facts = collect(sourceRecord([
      comment({ id: 'missing-account', accountId: null, accountType: 'app', created: '2026-08-05T05:01:00.000Z' }),
    ]))

    expect(facts[0]).toMatchObject({
      authorAccountId: null, authorAccountType: 'app', identityStatus: 'missing', authorKind: 'unknown',
    })
    expect(facts[0]).not.toHaveProperty('displayName')
  })

  it('orders parsed instants across offsets and breaks instant ties by comment then account ID', () => {
    const facts = collect(sourceRecord([
      comment({ id: 'after-fall-back', accountId: 'person-1', accountType: 'atlassian', created: '2026-11-01T01:10:00-05:00' }),
      comment({ id: 'before-fall-back', accountId: 'person-2', accountType: 'atlassian', created: '2026-11-01T01:50:00-04:00' }),
      comment({ id: 'tie', accountId: 'account-b', accountType: 'atlassian', created: '2026-11-01T05:00:00Z' }),
      comment({ id: 'tie', accountId: 'account-a', accountType: 'atlassian', created: '2026-11-01T13:00:00+08:00' }),
    ]))

    expect(facts.map(({ commentId, authorAccountId }) => [commentId, authorAccountId])).toEqual([
      ['tie', 'account-a'], ['tie', 'account-b'],
      ['before-fall-back', 'person-2'], ['after-fall-back', 'person-1'],
    ])
  })

  it('represents malformed or missing comment timestamps as null after valid instants', () => {
    const facts = collect(sourceRecord([
      comment({ id: 'missing', accountId: 'person-1', accountType: 'atlassian', created: null }),
      comment({ id: 'invalid', accountId: 'person-2', accountType: 'atlassian', created: 'not-a-timestamp' }),
      comment({ id: 'valid', accountId: 'person-3', accountType: 'atlassian', created: '2026-08-05T05:01:00.000Z' }),
    ]))

    expect(facts.map(({ commentId }) => commentId)).toEqual(['valid', 'invalid', 'missing'])
    expect(facts.slice(1)).toEqual(expect.arrayContaining([
      expect.objectContaining({ commentId: 'invalid', commentCreatedAt: null, commentUpdatedAt: null }),
      expect.objectContaining({ commentId: 'missing', commentCreatedAt: null, commentUpdatedAt: null }),
    ]))
  })

  it('retains all 16 body-free comments for the non-triage acceptance shape', () => {
    const record = sourceRecord(Array.from({ length: 16 }, (_, index) => comment({
      id: `comment-${16 - index}`,
      accountId: index % 2 === 0 ? 'person-1' : 'person-2',
      accountType: 'atlassian',
      created: `2026-08-05T05:${String(16 - index).padStart(2, '0')}:00.000Z`,
    })))
    const before = structuredClone(record)
    const facts = collect(record)

    expect(record).toEqual(before)
    expect(record.membershipReason).toBe('not_triage_eligible')
    expect(facts).toHaveLength(16)
    const expectedIds = Array.from({ length: 16 }, (_, index) => `comment-${index + 1}`)
    expect(facts.map(({ commentId }) => commentId)).toEqual(expectedIds)
    expect(facts.filter(({ authorAccountId }) => authorAccountId === 'person-1')).toHaveLength(8)
    expect(facts.filter(({ authorAccountId }) => authorAccountId === 'person-2')).toHaveLength(8)
  })

  it('rejects a comment without a stable comment ID', () => {
    expect(() => collect(sourceRecord([
      comment({ id: null, accountId: 'person-1', accountType: 'atlassian', created: '2026-08-05T05:01:00.000Z' }),
    ]))).toThrow('comment author facts require a comment ID')
  })
})
