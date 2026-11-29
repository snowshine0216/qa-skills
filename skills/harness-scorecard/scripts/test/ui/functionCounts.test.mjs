// Headline counts per function and the AI-discovered defect lists (owner 2026-11-17). Pure: apiResponse
// over an in-memory ledger.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { settle } from '../../lib/collector/settle/index.mjs'

const AS_OF = '2026-11-30'
const source = (ref = 't', kind = 't') => ({ kind, ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['areview-summary', 'areview-hand', 'areview-outcomes', 'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'usage']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))

// The view is the pipeline's Jenkins view, as the areview reader writes it (the ref's folder is a legacy hint only).
const viewOfRef = (ref) => (/reporteditor/.test(ref) ? 'ReportEditor' : /afternoon/.test(ref) ? 'LibraryHome' : null)
const tc = (id, date, job, ref, facts = {}) => row('pipeline-tc', `${date}:${job}:${id}`, date, { origin: 'areview', tc: id, triage: 'script', hand: null, inSummary: true, jiraKeys: [], ...facts }, { job, view: viewOfRef(ref), source: source(ref) })
// A Grok-era row (no origin): automation-review counts never read it.
const grokTc = (id, date, job, ref, facts = {}) => row('pipeline-tc', `${date}:${job}:${id}`, date, { tc: id, triage: 'script', hand: 'product', inSummary: true, jiraKeys: [], ...facts }, { job, view: viewOfRef(ref), source: source(ref) })
const defect = (key, date, labels, regression, extra = {}) => row('defect', key, date, { labels, regression, workflow: 'other', workflowBasis: null, status: 'To Do', resolution: null, created: `${date}T01:00:00.000-0400`, tcIds: [], featureKeys: [], ...extra })
const fix = (id, date, origin, prs) => row('fix', id, date, { origin, tc: id, step: prs.length ? 'merged' : 'plan', outcome: 'green', pr: prs[0] ?? null, prs })
const verify = (key, date, label) => row('verify', key, date, { label, labelAt: `${date}T02:00:00.000Z`, labelDateBasis: 'changelog', reopened: false, eligible: true, featureKeys: [] })
const plan = (key, date, status) => row('plan-scenario', `${key}:plan`, date, { kind: 'plan', status, key })
const run = (feature, name, date) => row('run-finding', `${feature}:${name}:run`, date, { kind: 'run', feature, run: name })

const rows = [
  tc('A_01', '2026-11-10', 'RE_A', '20261110-reporteditor/s.json', { hand: 'product' }),
  tc('A_02', '2026-11-10', 'RE_B', '20261110-reporteditor/s.json', { hand: 'hand-pass' }),
  tc('B_01', '2026-11-10', 'AF_A', '20261110-afternoon/s.json'),
  tc('B_02', '2026-11-11', 'AF_A', '20261111-afternoon/s.json', { hand: 'fallback' }),
  tc('C_01', '2026-11-11', 'AF_A', 'review-html/x.html', { inSummary: false, hand: 'product' }),
  grokTc('G_01', '2026-11-12', 'AF_G', '20261112-afternoon/s.json'),
  fix('F1', '2026-11-10', 'grok', ['r#1']), fix('F2', '2026-11-11', 'direct', ['r#2', 'r#3']), fix('F3', '2026-11-11', 'direct', ['r#2']), fix('F4', '2026-11-11', 'direct', []),
  defect('BCIN-1', '2026-11-10', ['ai-discovered'], 'yes', { workflow: 'pipeline', workflowBasis: 'regression-field' }),
  defect('BCIN-2', '2026-11-11', ['ai-discovered', 'ai-filed'], 'yes', { workflow: 'pipeline', workflowBasis: 'ticket-tc', tcIds: ['A_01'], status: 'Done', resolution: 'Done' }),
  defect('BCIN-3', '2026-11-12', ['ai-discovered'], 'new-feature', { workflow: 'qa-test-run', workflowBasis: 'regression-field', featureKeys: ['BCIN-1140'] }),
  defect('BCIN-4', '2026-11-12', ['ai-filed'], 'yes'),
  defect('BCIN-5', '2026-11-12', ['ai-discovered'], 'no'),
  defect('BCIN-6', '2026-11-12', ['ai-discovered'], null),
  defect('BCIN-7', '2026-11-12', [], 'yes'),
  verify('BCIN-8', '2026-11-12', 'pass'), verify('BCIN-9', '2026-11-12', 'pass'), verify('BCIN-10', '2026-11-12', 'block'), verify('BCIN-11', '2026-11-12', null), verify('BCIN-12', '2026-11-12', 'fail'),
  plan('BCIN-1140', '2026-11-01', 'approved'), plan('BCIN-1140-web', '2026-11-02', 'approved'), plan('BCIN-2000', '2026-11-03', 'active'), plan('BCIN-3000', '2026-11-04', 'approved'),
  run('BCIN-1140-web', 'r1', '2026-11-05'), run('BCIN-1140-ios', 'r2', '2026-11-06'), run('BCIN-10482', 'r3', '2026-11-07'),
]
const ledger = { rows, receipts }
const get = (path, query = '') => apiResponse(path, new URLSearchParams(query), ledger, AS_OF)
const countsOf = (id, query) => Object.fromEntries(get('/api/functions', query).body.functions.find((f) => f.id === id).counts.map((c) => [c.id, c]))

describe('headline counts per function (/api/functions → counts)', () => {
  it('Automation review: AI regression defects, jobs reviewed and hand repros by TC, from automation-review rows only', () => {
    const counts = countsOf('automation-review')
    expect(Object.keys(counts)).toEqual(['regression-defects', 'jobs-reviewed', 'hand-repros'])
    // jobs from summary TCs only; a pipeline run = one daily report of one pipeline (date × family); the Grok-era row is neither
    expect(counts['jobs-reviewed']).toMatchObject({ value: 3, parts: { pipelineRuns: 3, failedTcs: 4 } })
    // ai-discovered and Regression = Yes; ai-filed alone or no AI label is not counted
    expect(counts['regression-defects']).toMatchObject({ value: 2 })
    expect(counts['hand-repros']).toMatchObject({ value: 4, parts: { checks: 4 } })
  })

  it('Defect verify: verified pass, verified failed and verified block', () => {
    const counts = countsOf('defect-verify')
    expect(Object.keys(counts)).toEqual(['verified-pass', 'verified-fail', 'verified-block'])
    expect(counts['verified-pass'].value).toBe(2)
    expect(counts['verified-fail'].value).toBe(1)
    expect(counts['verified-block'].value).toBe(1)
  })

  it('New feature test: features with an approved plan, features tested, AI defects found by new feature testing', () => {
    const counts = countsOf('new-feature-test')
    expect(counts['features-plan-approved']).toMatchObject({ value: 2, keys: ['BCIN-1140', 'BCIN-3000'] })
    expect(counts['features-tested']).toMatchObject({ value: 2, keys: ['BCIN-10482', 'BCIN-1140'] })
    expect(counts['new-feature-defects'].value).toBe(1)
  })

  it('New feature test: leaked = confirmed escapes, split plan · run · other, right after the AI-found count (SPEC-nft-authentic §4.7)', () => {
    const escape = (key, date, state, missedAt) => defect(key, date, [], 'new-feature', { escapeFeature: 'BCIN-1140', escapeState: state, missedAt, featureKeys: ['BCIN-1140'] })
    const settled = (key, date) => ({ ...escape(key, date, 'rejected'), facts: { ...escape(key, date, 'rejected').facts, escapeSettledState: 'ai-found' } })
    const extra = [
      escape('BCIN-40', '2026-11-12', 'confirmed', 'plan'), escape('BCIN-41', '2026-11-12', 'confirmed', 'run'),
      escape('BCIN-42', '2026-11-12', 'confirmed', 'filing'), escape('BCIN-43', '2026-11-12', 'confirmed', undefined),
      escape('BCIN-44', '2026-11-03', 'confirmed', 'run'), escape('BCIN-45', '2026-11-12', 'candidate'),
      settled('BCIN-46', '2026-11-12'), { ...escape('BCIN-47', '2026-11-12', 'confirmed', 'plan'), facts: { ...escape('BCIN-47', '2026-11-12', 'confirmed', 'plan').facts, escapeFeature: undefined } },
    ]
    const at = (query = '') => Object.fromEntries(apiResponse('/api/functions', new URLSearchParams(query), { rows: [...rows, ...extra], receipts }, AS_OF)
      .body.functions.find((f) => f.id === 'new-feature-test').counts.map((c) => [c.id, c]))
    expect(at()['new-feature-leaked']).toEqual({ id: 'new-feature-leaked', value: 5, parts: { plan: 1, run: 2, other: 2 } })
    expect(at('from=2026-11-10')['new-feature-leaked']).toMatchObject({ value: 4, parts: { plan: 1, run: 1, other: 2 } })
    const ids = Object.keys(at())
    expect(ids.indexOf('new-feature-leaked')).toBe(ids.indexOf('new-feature-defects') + 1)
  })

  it('counts follow the span', () => {
    expect(countsOf('automation-review', 'from=2026-11-11')['jobs-reviewed'].parts.pipelineRuns).toBe(1)
    expect(countsOf('new-feature-test', 'to=2026-11-05')['features-tested'].value).toBe(1)
  })
})

describe('a Grok-era AI-filed defect (Jira row only) after the Grok source is gone (SPEC-verify-areview-cost §4.2)', () => {
  const jiraOnly = { ...defect('BCIN-90', '2026-11-05', ['ai-filed'], 'yes'), source: source('jira:BCIN-90', 'jira-search') }
  const settled = settle({ rows: [jiraOnly], asOf: AS_OF })
  const fnMetric = (id) => apiResponse('/api/functions', new URLSearchParams(), { rows: settled, receipts }, AS_OF)
    .body.functions.find((f) => f.id === 'automation-review').metrics.find((r) => r.metricId === id)

  it('is still placed on the pipeline by its Regression field', () => {
    expect(settled[0].facts).toMatchObject({ workflow: 'pipeline', workflowBasis: 'regression-field' })
  })

  it('is still counted by defect.count on the Automation review tab', () => {
    expect(fnMetric('defect.count')).toMatchObject({ count: 1 })
  })
})

describe('/api/ai-defects (AI-discovered defects by the Jira Regression field)', () => {
  const { status, body } = get('/api/ai-defects')

  it('regression: ai-discovered with Regression = Yes, newest first, with how each was linked', () => {
    expect(status).toBe(200)
    expect(body.regression).toEqual([
      expect.objectContaining({ key: 'BCIN-2', created: '2026-11-11', status: 'Done', resolution: 'Done', linkedBy: 'ticket-tc', tcIds: ['A_01'], featureKeys: [] }),
      expect.objectContaining({ key: 'BCIN-1', created: '2026-11-10', status: 'To Do', resolution: null, linkedBy: 'regression-field', tcIds: [], featureKeys: [] }),
    ])
  })

  it('each regression row carries exactly the list columns, so no other Jira field leaks', () => {
    const KEYS = ['assignee', 'created', 'featureKeys', 'key', 'labels', 'linkedBy', 'project', 'release', 'resolution', 'status', 'summary', 'tcIds', 'updated']
    body.regression.forEach((row) => expect(Object.keys(row).sort()).toEqual(KEYS))
  })

  it('new feature: ai-discovered with Regression = Found by new feature testing', () => {
    expect(body.newFeature.map((d) => [d.key, d.featureKeys])).toEqual([['BCIN-3', ['BCIN-1140']]])
  })

  it('the no-TC to-do keeps a Regression = Yes defect linked only by the field; a new-feature one needs no pipeline TC', () => {
    expect(get('/api/untagged').body.defects.map((d) => d.key)).toEqual(['BCIN-4', 'BCIN-5', 'BCIN-6', 'BCIN-1'])
  })

  it('every AI-claimed defect is counted by its Regression value, so none is left unexplained', () => {
    expect(body.byRegression).toEqual({ yes: 3, 'new-feature': 1, no: 1, other: 0, unset: 1 })
  })
})

describe('hand repros are counted by TC (SPEC areview-tab-disclosure D1)', () => {
  it('two hand checks of one TC on two days are one repro and two checks', () => {
    const twice = [tc('H_01', '2026-11-10', 'J', 'x/s.json', { hand: 'product' }), tc('H_01', '2026-11-11', 'J', 'x/s.json', { hand: 'hand-pass' })]
    const body = apiResponse('/api/functions', new URLSearchParams(), { rows: twice, receipts }, AS_OF).body
    const counts = Object.fromEntries(body.functions.find((f) => f.id === 'automation-review').counts.map((c) => [c.id, c]))
    expect(counts['hand-repros']).toMatchObject({ value: 1, parts: { checks: 2 } })
  })
})
