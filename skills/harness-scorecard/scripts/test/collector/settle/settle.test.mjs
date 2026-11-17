import { describe, expect, it } from 'vitest'
import { settle } from '../../../lib/collector/settle/index.mjs'
import { validateRow } from '../../../lib/ledger/schema.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-14T00:00:00Z' }
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: null, view: null, job: null, model: null, source, facts, ...extra })

describe('settle (collector, in memory before the write)', () => {
  const rows = [
    row('fix', 'grok:TC1:2026-10-01', '2026-10-01', { origin: 'grok', tc: 'TC1', step: 'handed', approved: null, pr: null, bounced: false, bouncedAt: null, outcome: 'open', risky: [] }),
    row('fix', 'fixjobs:TC1:2026-10-02', '2026-10-02', { origin: 'fixjobs', tc: 'TC1', step: 'pr', approved: true, pr: 'mstr-kiai/web-dossier#1', prs: ['mstr-kiai/web-dossier#1'], risky: [], disposition: null, fixBotSignal: false, attempts: ['2026-10-02'], outcome: 'open' }, { source: { ...source, kind: 'fixjobs-run' } }),
    row('fix', 'fixjobs:TC2:2026-10-02', '2026-10-02', { origin: 'fixjobs', tc: 'TC2', step: 'planned', approved: false, pr: null, prs: [], risky: [], disposition: 'no-code', fixBotSignal: false, attempts: ['2026-10-02'], outcome: 'open' }, { source: { ...source, kind: 'fixjobs-run' } }),
    row('defect', 'BCIN-5', '2026-10-10', { labels: ['ai-discovered'], resolution: 'Done', mergedPrs: 0, links: ['BCIN-1140'] }),
    row('run-finding', 'BCIN-1140-web:r1:I-01', '2026-10-01', { kind: 'finding', jiraKey: 'BCIN-5', verdict: 'real' }),
  ]
  const prs = [{ repo: 'mstr-kiai/web-dossier', number: 1, state: 'MERGED', createdAt: '2026-10-02T00:00:00Z', mergedAt: '2026-10-03T00:00:00Z', firstCiGreen: true, reverted: false, keys: [], tcs: [] }]
  const out = settle({ rows, prs, defectEvidence: { 'BCIN-5': 1 }, runs: null, asOf: '2026-11-30' })

  it('joins, settles and adds expected defects; no fix-jobs task row survives', () => {
    expect(out.filter((r) => r.lane === 'fix').map((r) => [r.id, r.facts.outcome])).toEqual([
      ['fix:direct:TC2:2026-10-02', 'abandoned'],
      ['fix:grok:TC1:2026-10-01', 'green'],
    ])
    expect(out.find((r) => r.id === 'defect:BCIN-5').facts).toMatchObject({ mergedPrs: 1, workflow: 'qa-test-run' })
    expect(out.find((r) => r.id === 'run-finding:BCIN-1140-web:r1:expected:BCIN-5').facts.outcome).toBe('found')
  })

  it('every settled row is a valid ledger row', () => {
    out.forEach((r) => expect(validateRow(r)).toEqual({ ok: true, errors: [] }))
  })
})

describe('settle attaches session usage as its last step', () => {
  it('a fix-jobs task joined into a fix row carries the stamped session usage and model', () => {
    const fixjobs = { ...source, kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/A/events/task-end.json' }
    const task = row('fix', 'fixjobs:TC3:2026-10-02', '2026-10-02', { origin: 'fixjobs', tc: 'TC3', step: 'planned', approved: false, pr: null, prs: [], risky: [], disposition: 'no-code', fixBotSignal: false, attempts: ['2026-10-02'], outcome: 'open', fixJobsRefs: [fixjobs.ref] }, { source: fixjobs })
    const session = row('session-usage', 'claude:s1', '2026-10-02', { runtime: 'claude', sessionId: 's1', status: 'reported', costUsd: 2, primaryModel: 'claude-opus-5-5', runs: [{ skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/A' }] }, { model: 'claude-opus-5-5', source: { ...source, kind: 'usage-claude', ref: 'harness-scorecard/cache/usage/claude-s1.json' } })
    const settled = settle({ rows: [task, session], asOf: '2026-11-30' })
    expect(settled.find((r) => r.lane === 'fix')).toMatchObject({ model: 'claude-opus-5-5', facts: { usage: { covered: true, costUsd: 2 } } })
    expect(settled.find((r) => r.lane === 'session-usage').facts.attribution.class).toBe('single')
  })

  it('carried stored rows join usage only, and a fresh row with the same id wins', () => {
    const fixjobs = { ...source, kind: 'fixjobs-run', ref: 'qa-wdio-fix-jobs/A/events/task-end.json' }
    const stored = row('fix', 'direct:TC4:2026-10-02', '2026-10-02', { origin: 'direct', tc: 'TC4', outcome: 'green', fixJobsRefs: [fixjobs.ref] }, { source: fixjobs })
    const session = row('session-usage', 'claude:s2', '2026-10-02', { runtime: 'claude', sessionId: 's2', status: 'reported', costUsd: 1, primaryModel: 'claude-opus-5-5', runs: [{ skill: 'qa-wdio-fix-jobs', runDir: 'qa-wdio-fix-jobs/A' }] }, { source: { ...source, kind: 'usage-claude' } })
    const settled = settle({ rows: [session], asOf: '2026-11-30', carried: [stored] })
    expect(settled.find((r) => r.id === stored.id)).toMatchObject({ facts: { outcome: 'green', usage: { covered: true, costUsd: 1 } } })
    expect(settled.find((r) => r.lane === 'session-usage').facts.attribution).toMatchObject({ class: 'single', rowIds: [stored.id] })
    const staleSession = { ...session, facts: { ...session.facts, costUsd: 99 } }
    expect(settle({ rows: [session], asOf: '2026-11-30', carried: [staleSession] }).filter((r) => r.id === session.id).map((r) => r.facts.costUsd)).toEqual([1])
  })
})

describe('settle marks escapes on defects after expected defects', () => {
  it('a defect on a run feature from the run list (no findings) becomes an escape candidate', () => {
    const d = row('defect', 'BCIN-7', '2026-10-10', { labels: [], resolution: 'Done', mergedPrs: 0, links: ['BCIN-1140'], regression: 'new-feature' })
    const out = settle({ rows: [d], runs: [{ feature: 'BCIN-1140-web', run: 'r1', date: '2026-10-01' }], asOf: '2026-11-30' })
    expect(out.find((r) => r.id === 'defect:BCIN-7').facts).toMatchObject({ escapeState: 'candidate', escapeFeature: 'BCIN-1140' })
  })
})
