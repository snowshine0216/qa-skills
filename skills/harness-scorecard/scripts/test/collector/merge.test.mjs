import { describe, expect, it } from 'vitest'
import { carriedRows, evidenceCounts, mergeArchived, readSources, seenUpdates } from '../../lib/collector/merge.mjs'
import { linkRecords } from '../../lib/collector/settle/usage.mjs'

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

// T40: the record join (settle/usage.mjs) needs both sides every collect: run units and task-metric records.
// The usage lanes are never carried: a stored session or run-cost row stays as stored and joins nothing.
describe('carriedRows: the stored side of the record join a partial collect did not read', () => {
  const stored = (lane, id, kind, facts = {}) => ({ id: `${lane}:${id}`, lane, date: '2026-11-17', project: null, view: null, job: null, model: 'm', revision: 3, source: { kind, ref: id, hash: null, readAt: 't' }, facts })
  const rows = [
    stored('session-usage', 'claude:s1', 'usage-claude', { attribution: { class: 'single', rowIds: [] } }),
    stored('run-cost', 'claude:s1:qa-test-plan/BCIN-2', 'usage-run-cost', { runDir: 'qa-test-plan/BCIN-2' }),
    stored('fix', 'direct:TC1', 'fixjobs-run', { outcome: 'green', usage: { covered: true }, records: { ids: ['task-metric:x'], costUsd: 1 }, models: ['a', 'b'], modelSource: 'record' }),
    stored('pipeline-tc', 'd:J:TC2', 'grok-summary-json'), // the retired Grok source: never carried
    stored('plan-scenario', 'BCIN-2:plan', 'qa-test-plan'),
    stored('defect', 'BCIN-5', 'jira-issue'),
    stored('verify', 'BCED-8036', 'jira-issue', { label: 'pass', records: { ids: ['task-metric:y'], costUsd: null } }),
    stored('task-metric', 'qa-wdio-fix-jobs:A', 'taskmetrics', { skill: 'qa-wdio-fix-jobs', costUsd: 1 }),
  ]
  const ids = (read) => carriedRows(rows, new Set(read)).map((r) => r.id)

  it('records when taskmetrics was not read; run rows when their own source was not read; never the usage lanes or other lanes', () => {
    expect(ids(['fixjobs', 'skills', 'jira'])).toEqual(['task-metric:qa-wdio-fix-jobs:A'])
    expect(ids(['usage', 'jira', 'taskmetrics'])).toEqual(['fix:direct:TC1', 'plan-scenario:BCIN-2:plan'])
    expect(ids(['fixjobs', 'skills', 'jira', 'taskmetrics'])).toEqual([])
  })

  it('a collect that does not read usage carries no session or run-cost row', () => {
    expect(ids(['fixjobs', 'skills', 'jira', 'taskmetrics'])).toEqual([])
    expect(ids([])).not.toContain('session-usage:claude:s1')
    expect(ids([])).not.toContain('run-cost:claude:s1:qa-test-plan/BCIN-2')
  })

  // A defect-verify record links verify rows (Jira). A collect whose Jira read failed or was skipped must
  // still join them, or the verify rows lose their records.
  it('verify rows when Jira was not read, without their old link facts', () => {
    expect(ids(['fixjobs', 'skills', 'taskmetrics'])).toEqual(['verify:BCED-8036'])
    expect(carriedRows(rows, new Set(['taskmetrics'])).find((r) => r.lane === 'verify').facts).toEqual({ label: 'pass' })
  })

  it('drops the stored revision and the run row\'s old link facts, legacy usage included (the join recomputes them); records keep theirs', () => {
    const carried = carriedRows(rows, new Set())
    const fix = carried.find((r) => r.lane === 'fix')
    const record = carried.find((r) => r.lane === 'task-metric')
    expect(fix).not.toHaveProperty('revision')
    expect(fix.facts).toEqual({ outcome: 'green' })
    expect(record).not.toHaveProperty('revision')
    expect(record.facts).toEqual({ skill: 'qa-wdio-fix-jobs', costUsd: 1 })
    expect(rows[2].facts.usage).toEqual({ covered: true })
  })
})

// Review finding 6: a carried row whose model came from its records must not keep that model, or a carry that links
// no record labels it (e.g. 'mixed') as declared. The reader's hint (facts.declaredModel, set when linking) comes back.
describe('carriedRows: a record-derived model is replaced by the reader\'s hint', () => {
  const unit = (model, facts) => ({ id: 'plan-scenario:BCIN-1:x', lane: 'plan-scenario', date: '2026-11-20', project: null, view: null, job: null, model, source: { kind: 'qa-test-plan', ref: 'qa-test-plan/BCIN-1/x' }, facts })
  const carry = (row) => carriedRows([row], new Set(['taskmetrics']))[0]
  const records = { ids: ['task-metric:r'], costUsd: null }

  it('restores the hint the reader gave, or null when it gave none', () => {
    const hinted = carry(unit('mixed', { records, models: ['a', 'b'], modelSource: 'record', declaredModel: 'claude-opus-5-5' }))
    expect([hinted.model, hinted.facts]).toEqual(['claude-opus-5-5', {}])
    expect(carry(unit('mixed', { records, models: ['a', 'b'], modelSource: 'record' })).model).toBeNull()
  })
  it('a declared model stays (it is the reader\'s own hint)', () => {
    expect(carry(unit('claude-opus-5-5', { modelSource: 'declared' })).model).toBe('claude-opus-5-5')
  })
  it('carried and joined with no record: never "mixed" marked declared', () => {
    const [none] = linkRecords([carry(unit('mixed', { records, models: ['a', 'b'], modelSource: 'record' }))])
    expect([none.model, none.facts.modelSource]).toEqual([null, undefined])
    const [hint] = linkRecords([carry(unit('mixed', { records, models: ['a', 'b'], modelSource: 'record', declaredModel: 'claude-opus-5-5' }))])
    expect([hint.model, hint.facts.modelSource]).toEqual(['claude-opus-5-5', 'declared'])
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
