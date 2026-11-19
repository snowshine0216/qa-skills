import { describe, expect, it } from 'vitest'
import { carriedRows, evidenceCounts, mergeArchived, readSources, seenUpdates } from '../../lib/collector/merge.mjs'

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

describe('carriedRows: the stored side of the usage join a partial collect did not read', () => {
  const stored = (lane, id, kind, facts = {}) => ({ id: `${lane}:${id}`, lane, date: '2026-11-17', project: null, view: null, job: null, model: 'm', revision: 3, source: { kind, ref: id, hash: null, readAt: 't' }, facts })
  const rows = [
    stored('session-usage', 'claude:s1', 'usage-claude', { attribution: { class: 'single', rowIds: [] } }),
    stored('fix', 'direct:TC1', 'fixjobs-run', { outcome: 'green', usage: { covered: true }, models: ['a', 'b'], modelSource: 'usage' }),
    stored('pipeline-tc', 'd:J:TC2', 'grok-summary-json'),
    stored('plan-scenario', 'BCIN-2:plan', 'qa-test-plan'),
    stored('defect', 'BCIN-5', 'jira-issue'),
    stored('verify', 'BCED-8036', 'jira-issue', { label: 'pass', usage: { covered: false } }),
  ]
  const ids = (read) => carriedRows(rows, new Set(read)).map((r) => r.id)

  it('session rows when usage was not read; run rows when their own source was not read; never other lanes', () => {
    expect(ids(['fixjobs', 'grok', 'skills', 'jira'])).toEqual(['session-usage:claude:s1'])
    expect(ids(['usage', 'jira'])).toEqual(['fix:direct:TC1', 'pipeline-tc:d:J:TC2', 'plan-scenario:BCIN-2:plan'])
    expect(ids(['usage', 'fixjobs', 'grok', 'skills', 'jira'])).toEqual([])
  })

  // An rtt-verify session pays for verify rows (Jira). A collect whose Jira read failed or was
  // skipped must still join it, or the session reads "unmatched" and RTT verify loses its spend.
  it('verify rows when Jira was not read, without their old usage facts', () => {
    expect(ids(['usage', 'fixjobs', 'grok', 'skills'])).toEqual(['verify:BCED-8036'])
    expect(carriedRows(rows, new Set(['usage'])).find((r) => r.lane === 'verify').facts).toEqual({ label: 'pass' })
  })

  it('drops the stored revision and the run row\'s old usage facts (the join recomputes them); session rows keep theirs', () => {
    const [session, fix] = carriedRows(rows, new Set())
    expect(session).not.toHaveProperty('revision')
    expect(session.facts.attribution).toEqual({ class: 'single', rowIds: [] })
    expect(fix).not.toHaveProperty('revision')
    expect(fix.facts).toEqual({ outcome: 'green' })
    expect(rows[1].facts.usage).toEqual({ covered: true })
  })
})

describe('readSources: a source whose every receipt errored was not read', () => {
  const ids = { jira: ['jira'], usage: ['usage'], skills: ['qa-test-plan', 'qa-test-run'] }
  const r = (sourceId, status) => ({ sourceId, status })
  it('drops a source whose receipts are all errors, keeps partial and mixed ones', () => {
    const read = readSources(new Set(['jira', 'usage', 'skills']), [r('jira', 'error'), r('usage', 'ok'), r('qa-test-plan', 'error'), r('qa-test-run', 'partial')], ids)
    expect([...read].sort()).toEqual(['skills', 'usage'])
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
