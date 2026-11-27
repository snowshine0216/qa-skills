import { describe, expect, it } from 'vitest'
import { settle } from '../../../lib/collector/settle/index.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: null, view: null, job: null, model: null, source, facts, ...extra })

describe('settle (collector, in memory before the write)', () => {
  const rows = [
    row('fix', 'fixjobs:TC1:2026-10-02', '2026-10-02', { origin: 'fixjobs', tc: 'TC1', step: 'pr', approved: true, pr: 'mstr-kiai/web-dossier#1', prs: ['mstr-kiai/web-dossier#1'], risky: [], disposition: null, fixBotSignal: false, attempts: ['2026-10-02'], outcome: 'open' }, { source: { ...source, kind: 'fixjobs-run' } }),
    row('fix', 'fixjobs:TC2:2026-10-02', '2026-10-02', { origin: 'fixjobs', tc: 'TC2', step: 'planned', approved: false, pr: null, prs: [], risky: [], disposition: 'no-code', fixBotSignal: false, attempts: ['2026-10-02'], outcome: 'open' }, { source: { ...source, kind: 'fixjobs-run' } }),
    row('defect', 'BCIN-5', '2026-10-10', { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 0, links: ['BCIN-1140'] }),
    row('run-finding', 'BCIN-1140-web:r1:I-01', '2026-10-01', { kind: 'finding', jiraKey: 'BCIN-5', verdict: 'real' }),
  ]
  const prs = [{ repo: 'mstr-kiai/web-dossier', number: 1, state: 'MERGED', createdAt: '2026-10-02T00:00:00Z', mergedAt: '2026-10-03T00:00:00Z', firstCiGreen: true, reverted: false, keys: [], tcs: [] }]
  const out = settle({ rows, prs, defectEvidence: { 'BCIN-5': 1 }, runs: null, asOf: '2026-11-30' })

  it('settles; every fix-jobs task is a direct fix, and no expected-defect row is added (§4.4)', () => {
    expect(out.filter((r) => r.lane === 'fix').map((r) => [r.id, r.facts.outcome])).toEqual([
      ['fix:direct:TC1:2026-10-02', 'green'],
      ['fix:direct:TC2:2026-10-02', 'abandoned'],
    ])
    expect(out.find((r) => r.id === 'defect:BCIN-5').facts).toMatchObject({ mergedPrs: 1, workflow: 'qa-test-run' })
    expect(out.filter((r) => r.facts.kind === 'expected-defect')).toEqual([])
  })

  it('every settled row is a valid ledger row', () => {
    out.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
  })
})

// T40: the last step links run units to their task-metric records (settle/usage.mjs); session rows pay for nothing.
const record = (folder, costUsd) => row('task-metric', `qa-wdio-fix-jobs:${folder}`, '2026-10-02', {
  skill: 'qa-wdio-fix-jobs', taskType: 'wdio_fix_run', runId: folder, jiraKey: null, costUsd, context: {},
  attempts: [{ n: 1, kind: 'session', outcome: 'ok', model: 'claude-opus-5-5', elapsed_seconds: 1, llm_cost_usd: costUsd }],
}, { model: 'claude-opus-5-5', source: { ...source, kind: 'taskmetrics', ref: `qa-wdio-fix-jobs/${folder}/metrics/wdio_fix_${folder}.json` } })

describe('settle links task-metric records as its last step', () => {
  it('a fix-jobs task joined into a fix row links the record of its folder and takes its model', () => {
    const fixjobs = { ...source, kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/A/events/task-end.json' }
    const task = row('fix', 'fixjobs:TC3:2026-10-02', '2026-10-02', { origin: 'fixjobs', tc: 'TC3', step: 'planned', approved: false, pr: null, prs: [], risky: [], disposition: 'no-code', fixBotSignal: false, attempts: ['2026-10-02'], outcome: 'open', fixJobsRefs: [fixjobs.ref] }, { source: fixjobs })
    const rec = record('A', 2)
    const settled = settle({ rows: [task, rec], asOf: '2026-11-30' })
    expect(settled.find((r) => r.lane === 'fix')).toMatchObject({ model: 'claude-opus-5-5', facts: { records: { ids: [rec.id], costUsd: 2 }, modelSource: 'record' } })
    expect(settled.find((r) => r.lane === 'task-metric')).toEqual(rec)
  })

  it('carried stored rows join the records, and a fresh row with the same id wins', () => {
    const fixjobs = { ...source, kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/A/events/task-end.json' }
    const stored = row('fix', 'direct:TC4:2026-10-02', '2026-10-02', { origin: 'direct', tc: 'TC4', outcome: 'green', fixJobsRefs: [fixjobs.ref] }, { source: fixjobs })
    const rec = record('A', 1)
    const settled = settle({ rows: [rec], asOf: '2026-11-30', carried: [stored] })
    expect(settled.find((r) => r.id === stored.id)).toMatchObject({ facts: { outcome: 'green', records: { ids: [rec.id], costUsd: 1 } } })
    const staleRecord = { ...rec, facts: { ...rec.facts, costUsd: 99 } }
    expect(settle({ rows: [rec], asOf: '2026-11-30', carried: [staleRecord] }).filter((r) => r.id === rec.id).map((r) => r.facts.costUsd)).toEqual([1])
  })
})

describe('settle marks escapes on defects after expected defects', () => {
  it('a defect on a run feature from the run list (no findings) becomes an escape candidate', () => {
    const d = row('defect', 'BCIN-7', '2026-10-10', { labels: [], resolution: 'Done', mergedPrs: 0, links: ['BCIN-1140'], regression: 'new-feature' })
    const out = settle({ rows: [d], runs: [{ feature: 'BCIN-1140-web', run: 'r1', date: '2026-10-01' }], asOf: '2026-11-30' })
    expect(out.find((r) => r.id === 'defect:BCIN-7').facts).toMatchObject({ escapeState: 'candidate', escapeFeature: 'BCIN-1140' })
  })
})
