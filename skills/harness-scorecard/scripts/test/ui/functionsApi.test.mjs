// By-function API routes (SPEC-by-function, plan task 7). Pure: apiResponse over an in-memory ledger.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'

const AS_OF = '2026-11-30'
const source = (ref = 't') => ({ kind: 't', ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['grok-summary-json', 'grok-hand-report', 'grok-fix-artifacts', 'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'usage']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))

const tc = (id, date, job, ref, facts) => row('pipeline-tc', `${date}:${job}:${id}`, date, { tc: id, triage: 'script', hand: null, inSummary: true, jiraKeys: [], ...facts }, { job, source: source(ref) })
const rows = [
  tc('BCIN-9416_12', '2026-11-10', 'RE_A', '20261110-reporteditor/s.json', { triage: 'possible-prod', hand: 'product', handAt: '2026-11-11' }),
  tc('TC85100_3', '2026-11-10', 'RE_A', '20261110-reporteditor/s.json', {}),
  tc('TC1_01', '2026-11-10', 'AF_B', '20261110-afternoon/s.json', {}),
  row('defect', 'BCIN-10526', '2026-11-11', { labels: ['ai-filed'], workflow: 'pipeline', tcIds: ['BCIN-9416_12'], resolution: 'Done', mergedPrs: 1, featureKeys: ['BCIN-9416'], status: 'Done', created: '2026-11-11T01:00:00.000-0400' }),
  row('defect', 'BCIN-10815', '2026-11-15', { labels: ['ai-discovered'], workflow: 'qa-test-run', tcIds: [], resolution: null, mergedPrs: 0, featureKeys: ['BCIN-1140'], status: 'To Do', created: '2026-11-15T01:00:00.000-0400' }),
  row('defect', 'BCIN-10705', '2026-11-10', { labels: ['ai-filed'], workflow: 'other', tcIds: ['BCIN-10482_16'], resolution: 'Done', mergedPrs: 0, featureKeys: [], status: 'Done', created: '2026-11-10T01:00:00.000-0400' }),
  row('defect', 'BCIN-10818', '2026-11-15', { labels: ['ai-filed'], workflow: 'other', tcIds: [], resolution: null, mergedPrs: 0, featureKeys: [], status: 'To Do', created: '2026-11-15T01:00:00.000-0400' }),
  row('defect', 'BCIN-1', '2026-10-20', { labels: [], workflow: 'other', resolution: 'Done', resolutiondate: '2026-10-25T10:00:00.000-0400', featureKeys: ['BCIN-1140'], status: 'Done', created: '2026-10-20T01:00:00.000-0400' }),
  row('verify', 'BCIN-1', '2026-10-28', { label: 'pass', labelAt: '2026-10-28T02:00:00.000Z', labelDateBasis: 'changelog', reopened: false, eligible: true, featureKeys: ['BCIN-1140'] }),
  row('verify', 'BCIN-2', '2026-11-20', { label: 'block', labelAt: '2026-11-20T02:00:00.000Z', labelDateBasis: 'changelog', reopened: null, eligible: true, featureKeys: [] }),
  row('author-pr', 'repo#1', '2026-11-01', { key: 'BCIN-1140', merged: true, mergedAt: '2026-11-03', firstCiGreen: true, contract: [{ covered: true }, { covered: false }] }),
  row('plan-scenario', 'BCIN-1140:plan', '2026-11-01', { kind: 'plan', status: 'approved', key: 'BCIN-1140' }),
]
const ledger = { rows, receipts }
const get = (path, query = '') => apiResponse(path, new URLSearchParams(query), ledger, AS_OF)

describe('/api/functions', () => {
  const { status, body } = get('/api/functions')
  const fn = (id) => body.functions.find((f) => f.id === id)

  it('returns the three functions with their own metrics, skills, totals and turnaround', () => {
    expect(status).toBe(200)
    expect(body.functions.map((f) => f.id)).toEqual(['automation-review', 'rtt-verify', 'new-feature-test'])
    expect(fn('rtt-verify').metrics.map((m) => m.metricId)).toEqual(['verify.precision', 'verify.fallback', 'verify.coverage'])
    expect(fn('rtt-verify').skills.map((s) => s.key)).toEqual(['verify'])
    expect(Object.keys(fn('rtt-verify').skills[0].results)).toEqual(['cost.coverage', 'cost.per-success', 'tokens.per-success', 'cost.per-run', 'time.active-per-success', 'time.active-per-run'])
    expect(fn('new-feature-test').totals.cost.metricId).toBe('cost.total:new-feature-test')
    expect(fn('automation-review').turnaround.map((t) => t.metricId)).toEqual(['turnaround.hand-verdict', 'turnaround.fix-merge:fix', 'turnaround.fix-merge:fixdirect'])
  })

  it('defect filing is split by workflow: pipeline on Automation review, qa-test-run on New feature test', () => {
    const count = (id) => fn(id).metrics.find((m) => m.metricId === 'defect.count')
    expect(count('automation-review')).toMatchObject({ count: 1, workflow: 'pipeline' })
    expect(fn('new-feature-test').metrics.find((m) => m.metricId === 'defect.precision')).toMatchObject({ workflow: 'qa-test-run', unitCount: 1 })
  })
})

describe('/api/pipelines (pipeline → job → TC)', () => {
  it('levels add up to the tab totals', () => {
    const { body } = get('/api/pipelines')
    expect(body.pipelines.map((p) => [p.key, p.tcCount, p.jobs.map((j) => [j.key, j.tcCount])])).toEqual([
      ['ReportEditor', 2, [['RE_A', 2]]], ['Afternoon', 1, [['AF_B', 1]]],
    ])
    expect(body.total).toBe(3)
    const job = body.pipelines[0].jobs[0]
    expect(job.metrics['hand.conclusive']).toMatchObject({ k: 1, n: 1 })
    expect(job.tcs.map((t) => t.tc).sort()).toEqual(['BCIN-9416_12', 'TC85100_3'])
  })
})

describe('/api/verified (RTT: one row per AI-verified defect)', () => {
  it('lists every verify-labelled defect in the span with its outcome', () => {
    const { body } = get('/api/verified')
    expect(body.defects).toEqual([
      expect.objectContaining({ key: 'BCIN-2', result: 'block', outcome: 'fell-back', resolved: null, verified: '2026-11-20' }),
      expect.objectContaining({ key: 'BCIN-1', result: 'pass', outcome: 'held', resolved: '2026-10-25', verified: '2026-10-28' }),
    ])
  })

  it('respects the span', () => {
    expect(get('/api/verified', 'from=2026-11-01').body.defects.map((d) => d.key)).toEqual(['BCIN-2'])
  })

  it('a failed verify reads as still reproducing, not as a fallback', () => {
    const failed = row('verify', 'BCIN-3', '2026-11-21', { label: 'fail', labelName: 'ai-verify-failed', labelAt: '2026-11-21T02:00:00.000Z', labelDateBasis: 'changelog', reopened: null, eligible: true, featureKeys: [] })
    const { body } = apiResponse('/api/verified', new URLSearchParams(), { rows: [...rows, failed], receipts }, AS_OF)
    expect(body.defects[0]).toMatchObject({ key: 'BCIN-3', result: 'fail', labelName: 'ai-verify-failed', outcome: 'still-reproduces' })
  })
})

describe('/api/untagged (AI defects with no TC in the ticket)', () => {
  it('lists AI-claimed defects still unlinked, with a named TC that was not found', () => {
    const { body } = get('/api/untagged')
    expect(body.defects).toEqual([
      { key: 'BCIN-10818', created: '2026-11-15', status: 'To Do', resolution: null, regression: null, tcNotFound: [] },
      { key: 'BCIN-10705', created: '2026-11-10', status: 'Done', resolution: 'Done', regression: null, tcNotFound: ['BCIN-10482_16'] },
    ])
  })
})

describe('/api/features (New feature test → by feature)', () => {
  it('one row per feature key on the new-feature lanes, with its metrics', () => {
    const { body } = get('/api/features')
    const feature = body.features.find((f) => f.key === 'BCIN-1140')
    expect(feature.metrics['author.merged']).toMatchObject({ k: 1, n: 1 })
    expect(feature.metrics['author.contract-coverage']).toMatchObject({ k: 1, n: 2 })
    expect(feature.metrics['cost.total:new-feature-test'].metricId).toBe('cost.total:new-feature-test')
  })

  it('the feature filter and the feature split are accepted by the existing routes', () => {
    expect(get('/api/results', 'feature=BCIN-1140').status).toBe(200)
    expect(get('/api/breakdown', 'metric=defect.count&dim=feature').body.groups.map((g) => g.key)).toEqual(expect.arrayContaining(['BCIN-9416', 'BCIN-1140']))
  })
})

describe('review fixes (Checkpoint C)', () => {
  it('the drill levels add up to the tab metric, not just in TC counts', () => {
    const drill = get('/api/pipelines').body
    const total = get('/api/results').body.results.find((r) => r.metricId === 'review.coverage')
    expect(drill.pipelines.reduce((sum, p) => sum + p.metrics['review.coverage'].n, 0)).toBe(total.n)
    expect(drill.total).toBe(total.n + total.pending)
  })

  it('a violated invariant shows as an error on the function tabs too, never a silent number', () => {
    const broken = row('fix', 'direct:T9_01:2026-11-10', '2026-11-10', { tc: 'T9_01', origin: 'direct', outcome: 'green', step: 'pr', bounced: false })
    const body = apiResponse('/api/functions', new URLSearchParams(), { rows: [...rows, broken], receipts }, AS_OF).body
    expect(body.violations.map((v) => v.name)).toContain('fix-funnel-consistency')
    const tile = body.functions.find((f) => f.id === 'automation-review').metrics.find((m) => m.metricId === 'fixdirect.success')
    expect(tile).toMatchObject({ state: 'error', reason: 'INVARIANT:fix-funnel-consistency', value: null })
  })
})
