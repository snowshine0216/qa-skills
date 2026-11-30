import { describe, it, expect } from 'vitest'
import {
  QUEUE_JQL,
  queueJql,
  splitOrderBy,
  sortByUpdatedAsc,
  summarizeIssue,
  withoutNotTestable,
} from '../../lib/verify/query.mjs'
import { consumptionQueueJql } from '../../../../../lib/qa-owners/consumption.mjs'

describe('QUEUE_JQL', () => {
  it('is the agreed Ready For Validation query', () => {
    expect(QUEUE_JQL).toBe(
      'type = Defect AND (assignee = currentUser() OR reporter = currentUser() )AND status = "Ready For Validation" ORDER BY updatedDate ASC',
    )
  })
})

describe('queueJql (auto-mode A4)', () => {
  it('defaults to the consumption QA owners queue', () => {
    expect(queueJql()).toBe(consumptionQueueJql())
    expect(queueJql({ mine: false })).toBe(consumptionQueueJql())
  })
  it('--mine keeps the currentUser queue', () => {
    expect(queueJql({ mine: true })).toBe(QUEUE_JQL)
  })
})

describe('splitOrderBy', () => {
  it('separates the where clause from ORDER BY', () => {
    expect(splitOrderBy('type = Defect ORDER BY updatedDate ASC')).toEqual({
      where: 'type = Defect',
      orderBy: 'updatedDate ASC',
    })
  })
  it('keeps a query without ORDER BY whole', () => {
    expect(splitOrderBy('type = Defect')).toEqual({ where: 'type = Defect', orderBy: '' })
  })
  it('is case-insensitive', () => {
    expect(splitOrderBy('a = 1 order by x desc').where).toBe('a = 1')
  })
})

describe('sortByUpdatedAsc', () => {
  const issues = [
    { key: 'B', fields: { updated: '2026-11-02T00:00:00.000+0000' } },
    { key: 'A', fields: { updated: '2026-11-01T00:00:00.000+0000' } },
    { key: 'C', fields: { updated: '2026-11-03T00:00:00.000+0000' } },
  ]
  it('orders oldest update first', () => {
    expect(sortByUpdatedAsc(issues).map((i) => i.key)).toEqual(['A', 'B', 'C'])
  })
  it('does not mutate its input', () => {
    const copy = [...issues]
    sortByUpdatedAsc(issues)
    expect(issues).toEqual(copy)
  })
})

describe('summarizeIssue', () => {
  it('flattens an issue and surfaces earlier verify labels', () => {
    const s = summarizeIssue({
      key: 'BCIN-1',
      fields: {
        summary: 'Crash on save',
        status: { name: 'Ready For Validation' },
        priority: { name: 'High' },
        updated: '2026-11-01T00:00:00.000+0000',
        labels: ['qa-bot-found', 'ai-verify-blocked'],
      },
    })
    expect(s).toEqual({
      key: 'BCIN-1',
      summary: 'Crash on save',
      status: 'Ready For Validation',
      priority: 'High',
      updated: '2026-11-01T00:00:00.000+0000',
      labels: ['qa-bot-found', 'ai-verify-blocked'],
      priorVerify: ['ai-verify-blocked'],
    })
  })
  it('tolerates missing fields', () => {
    expect(summarizeIssue({ key: 'X-1' }).priorVerify).toEqual([])
  })
})

describe('withoutNotTestable (V3.4)', () => {
  const of = (key, labels) => ({ key, fields: { labels } })
  it('drops issues labelled ai-verify-not-testable and keeps the rest in order', () => {
    const issues = [of('A', ['ai-verify-blocked']), of('B', ['x', 'ai-verify-not-testable']), of('C', undefined), { key: 'D' }]
    expect(withoutNotTestable(issues).map((i) => i.key)).toEqual(['A', 'C', 'D'])
  })
  it('does not mutate its input', () => {
    const issues = [of('B', ['ai-verify-not-testable'])]
    withoutNotTestable(issues)
    expect(issues).toHaveLength(1)
  })
})
