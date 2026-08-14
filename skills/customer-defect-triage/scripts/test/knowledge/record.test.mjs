import { describe, expect, it } from 'vitest'
import { buildClosedDefectRecord, validateClosedDefectRecord } from '../../lib/knowledge/record.mjs'
import {
  INPUT, SHADOW_PROPOSAL, acceptedOwnerFeedback, closedSnapshot, observation,
} from './fixtures.mjs'

describe('knowledge record', () => {
  it('copies accepted human ownership facts and ignores a shadow proposal', () => {
    const record = buildClosedDefectRecord({
      ...INPUT,
      ownerFeedback: acceptedOwnerFeedback('accepted-owner'),
      proposedOwner: SHADOW_PROPOSAL,
    })
    expect(record.lessons.acceptedOwnershipFacts).toEqual([
      expect.objectContaining({ accountId: 'accepted-owner' }),
    ])
    expect(JSON.stringify(record)).not.toContain('shadow-proposed-owner')
    expect(JSON.stringify(record)).not.toContain('Unaccepted Proposal')
  })

  it('freezes the built record', () => {
    const record = buildClosedDefectRecord(INPUT)
    expect(Object.isFrozen(record)).toBe(true)
    expect(Object.isFrozen(record.lessons)).toBe(true)
  })

  it('rejects owner feedback for a different issue', () => {
    expect(() => buildClosedDefectRecord({
      ...INPUT,
      ownerFeedback: { issueKey: 'BCDA-9', accepted: [] },
    })).toThrow('ISSUE_KEY_MISMATCH')
  })

  it('rejects a closure revision that is not a sha256 hex digest', () => {
    expect(() => buildClosedDefectRecord({
      ...INPUT,
      snapshot: closedSnapshot({ closureRevision: 'not-a-digest' }),
    })).toThrow('MISSING_CLOSURE_REVISION')
  })

  it('validates exact closed-record keys', () => {
    const record = buildClosedDefectRecord(INPUT)
    expect(validateClosedDefectRecord({ ...record, extra: true }).ok).toBe(false)
    expect(validateClosedDefectRecord(record).ok).toBe(true)
  })

  it('does not persist raw observation bodies', () => {
    const record = buildClosedDefectRecord({
      ...INPUT,
      observations: [observation({ body: 'raw jira comment body', excerpt: 'Sanitized lesson.' })],
    })
    expect(JSON.stringify(record)).not.toContain('raw jira comment body')
    expect(record.lessons.rootCause[0]).toEqual(expect.objectContaining({
      evidenceId: 'comment-1',
      excerpt: 'Sanitized lesson.',
    }))
  })
})
