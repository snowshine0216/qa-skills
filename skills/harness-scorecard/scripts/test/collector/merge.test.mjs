import { describe, expect, it } from 'vitest'
import { evidenceCounts, mergeArchived, seenUpdates } from '../../lib/collector/merge.mjs'

const source = { kind: 'jira-issue', ref: 'jira:BCIN-1', hash: null, readAt: '2026-11-14T00:00:00Z' }
const defect = (key, facts) => ({ id: `defect:${key}`, lane: 'defect', date: '2026-10-05', project: 'BCIN', view: null, job: null, model: null, source, facts })

describe('mergeArchived', () => {
  it('an archived row keeps the last stored facts (labels, resolution) and adds archived: true', () => {
    const stored = [defect('BCIN-1', { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 0 })]
    const fresh = [defect('BCIN-1', { labels: null, archived: true, factsComplete: false }), defect('BCIN-2', { labels: ['ai-filed'] })]
    expect(mergeArchived(fresh, stored).map((r) => r.facts)).toEqual([
      { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 0, archived: true, factsComplete: true },
      { labels: ['ai-filed'] },
    ])
  })
  it('an archived key never stored stays as the reader gave it', () => {
    const fresh = [defect('BCIN-9', { labels: null, archived: true, factsComplete: false })]
    expect(mergeArchived(fresh, [])).toEqual(fresh)
  })
})

describe('evidenceCounts', () => {
  it('turns GitHub evidence records into merged-PR counts per key', () => {
    expect(evidenceCounts({ 'BCIN-1': { mergedPrs: 2, prs: [], checkedAt: 't' }, 'BCIN-2': { mergedPrs: 0, prs: [], checkedAt: 't' } })).toEqual({ 'BCIN-1': 2, 'BCIN-2': 0 })
  })
})

describe('seenUpdates', () => {
  it('applies each observation in order with nextPresence and records only changes', () => {
    const current = new Map([['BCIN-1', 'listed'], ['BCIN-2', 'listed']])
    const observations = [
      { key: 'BCIN-1', observation: { kind: 'listed' } },
      { key: 'BCIN-2', observation: { kind: 'missing-from-complete-search' } },
      { key: 'BCIN-2', observation: { kind: 'fetched', result: 'unreadable', projectReadable: true } },
      { key: 'BCIN-3', observation: { kind: 'listed' } },
    ]
    expect(seenUpdates(current, observations, '2026-11-14T00:00:00Z')).toEqual([
      { key: 'BCIN-2', presence: 'archived', at: '2026-11-14T00:00:00Z', via: 'jira' },
      { key: 'BCIN-3', presence: 'listed', at: '2026-11-14T00:00:00Z', via: 'jira' },
    ])
  })
})
