import { describe, expect, it } from 'vitest'
import { buildClosedDefectRecord, validateClosedDefectRecord } from '../lib/closed-record.mjs'
import { renderClosedSummary } from '../lib/closed-summary.mjs'
import {
  INPUT, SHADOW_PROPOSAL, acceptedOwnerFeedback, closedSnapshot, observation,
} from './knowledge/fixtures.mjs'

const serialized = (value) => JSON.stringify(value)

describe('buildClosedDefectRecord', () => {
  it('builds one record from a closed snapshot', () => {
    const record = buildClosedDefectRecord(INPUT)
    expect(record.issueKey).toBe('BCDA-10880')
    expect(record.lifecycleGeneration).toBe(1)
    expect(record.closureRevision).toBe(INPUT.snapshot.closureRevision)
    expect(record.jira.primaryOwnerAccountId).toBe(INPUT.snapshot.primaryOwner.accountId)
  })

  it('excludes an unaccepted proposed owner from reusable facts', () => {
    const record = buildClosedDefectRecord({ ...INPUT, proposedOwner: SHADOW_PROPOSAL })
    expect(record.lessons.acceptedOwnershipFacts).toEqual([])
  })

  it('identifies a record by issue key, lifecycle generation, and closure revision', () => {
    const record = buildClosedDefectRecord(INPUT)
    expect([record.issueKey, record.lifecycleGeneration, record.closureRevision])
      .toEqual(['BCDA-10880', 1, INPUT.snapshot.closureRevision])
  })

  it('includes provenance without raw customer or Jira bodies', () => {
    const record = buildClosedDefectRecord(INPUT)
    expect(record.provenance).toEqual(expect.arrayContaining([
      expect.objectContaining({ evidenceId: 'comment-1' }),
    ]))
    expect(serialized(record)).not.toContain('Customer Acme')
    expect(serialized(record)).not.toContain(INPUT.snapshot.description)
  })

  it('keeps observation excerpts bounded and sanitized', () => {
    const record = buildClosedDefectRecord({
      ...INPUT,
      observations: [observation({ excerpt: `${'Confirmed in the customer environment. '.repeat(20)}` })],
    })
    expect(record.lessons.rootCause[0].excerpt.length).toBeLessThanOrEqual(240)
    expect(record.lessons.rootCause[0].evidenceId).toBe('comment-1')
  })

  it('rejects a non-closed snapshot', () => {
    expect(() => buildClosedDefectRecord({
      ...INPUT,
      snapshot: closedSnapshot({ status: 'In Progress', resolution: null, closedAt: null }),
    })).toThrow('NON_CLOSED_SNAPSHOT')
  })

  it('rejects a missing closure revision', () => {
    expect(() => buildClosedDefectRecord({
      ...INPUT,
      snapshot: closedSnapshot({ closureRevision: undefined }),
    })).toThrow('MISSING_CLOSURE_REVISION')
  })

  it('rejects an invalid evidence reference', () => {
    expect(() => buildClosedDefectRecord({
      ...INPUT,
      observations: [observation({ evidenceId: '' })],
    })).toThrow('INVALID_EVIDENCE_REF')
  })

  it('rejects unsanitized secret findings', () => {
    expect(() => buildClosedDefectRecord({
      ...INPUT,
      observations: [observation({ excerpt: 'password: CustomerPass123' })],
    })).toThrow('SECRET_FINDING')
  })

  it('rejects mismatched issue keys', () => {
    expect(() => buildClosedDefectRecord({
      ...INPUT,
      observations: [observation({ issueKey: 'BCDA-1' })],
    })).toThrow('ISSUE_KEY_MISMATCH')
  })

  it('does not mutate the input bundle', () => {
    const input = {
      snapshot: closedSnapshot(),
      observations: [observation()],
      ownerFeedback: { issueKey: 'BCDA-10880', accepted: [] },
    }
    const before = structuredClone(input)
    buildClosedDefectRecord(input)
    expect(input).toEqual(before)
  })
})

describe('validateClosedDefectRecord', () => {
  it('accepts a built closed record', () => {
    const record = buildClosedDefectRecord(INPUT)
    expect(validateClosedDefectRecord(record)).toEqual({ ok: true, errors: [] })
  })

  it('rejects a record that is missing its identity', () => {
    const record = { ...buildClosedDefectRecord(INPUT), closureRevision: '' }
    expect(validateClosedDefectRecord(record)).toEqual({
      ok: false,
      errors: expect.arrayContaining(['MISSING_CLOSURE_REVISION']),
    })
  })
})

describe('renderClosedSummary', () => {
  it('renders a sanitized closed-defect summary', () => {
    const record = buildClosedDefectRecord({
      ...INPUT,
      ownerFeedback: acceptedOwnerFeedback(),
    })
    const summary = renderClosedSummary(record)
    expect(summary).toContain('BCDA-10880')
    expect(summary).toContain(INPUT.snapshot.closureRevision)
    expect(summary).not.toContain('Customer Acme')
    expect(summary).not.toContain('password:')
  })
})
