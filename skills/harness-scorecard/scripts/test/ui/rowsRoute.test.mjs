// /api/rows?metric= returns the units behind a rate in four groups, each with its reason
// (SPEC-data-accuracy §4.5). Pure.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { applyCorrections } from '../../lib/ledger/corrections.mjs'

const source = { kind: 'test', ref: 't', hash: null, readAt: '2026-11-17T00:00:00Z' }
const receipt = (sourceId) => ({ sourceId, status: 'ok', startedAt: '2026-11-17T00:00:00Z', finishedAt: '2026-11-17T00:00:01Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null })
const defect = (key, facts) => ({
  id: `defect:${key}`, lane: 'defect', date: '2026-11-05', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { key, summary: `summary ${key}`, labels: [], resolution: 'Done', status: 'Done', escapeFeature: 'BCIN-100', ...facts }, corrections: [], verdictOverride: null,
})
const finding = (issueId, facts = {}) => ({
  id: `run-finding:BCIN-100-ios:r1:${issueId}`, lane: 'run-finding', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'finding', feature: 'BCIN-100-ios', run: 'r1', planKey: 'BCIN-100', issueId, title: `title ${issueId}`, verdict: null, jiraKey: null, ...facts },
  corrections: [], verdictOverride: null,
})
const answer = (rowId, field, to, reason) => ({ id: `c-${rowId}`, rowId, field, from: null, to, reason, actor: 'owner', at: '2026-11-18T00:00:00.000Z' })
const ledgerOf = (rows) => ({ rows, receipts: [receipt('jira'), receipt('qa-test-run'), receipt('qa-test-plan')] })
const get = (path, metric, rows) => apiResponse(path, new URLSearchParams(`metric=${metric}`), ledgerOf(rows), '2026-11-18').body

const recallRows = applyCorrections([
  defect('BCIN-1', { escapeState: 'ai-found', labels: ['ai-discovered'] }),
  defect('BCIN-2', { escapeState: 'confirmed', missedAt: 'run' }),
  defect('BCIN-3', { escapeState: 'confirmed' }),
  defect('BCIN-4', { escapeState: 'confirmed', missedAt: 'plan' }),
  defect('BCIN-10464', { escapeState: 'confirmed', missedAt: 'run', resolution: 'Will Not Fix' }),
  defect('BCIN-5', { escapeState: 'candidate' }),
], [answer('defect:BCIN-5', 'facts.escapeState', 'rejected', 'not new')])

describe('/api/rows for run recall', () => {
  const body = get('/api/rows', 'run.detection.recall-observed', recallRows)
  it('four groups whose sizes match k, n − k and pending from /api/results', () => {
    const result = get('/api/results', '', recallRows).results.find((r) => r.metricId === 'run.detection.recall-observed')
    expect([body.hits.length, body.misses.length, body.pending.length]).toEqual([result.k, result.n - result.k, result.pending])
    expect(body.leftOut.map((u) => u.key)).toEqual(['BCIN-4', 'BCIN-10464', 'BCIN-5'])
  })
  it('each defect item names the unit, its reason and its evidence', () => {
    expect(body.hits[0]).toMatchObject({
      rowId: 'defect:BCIN-1', key: 'BCIN-1', title: 'summary BCIN-1', feature: 'BCIN-100', evidenceId: 'defect:BCIN-1',
      reason: { code: 'ai-found-real', text: 'ai-discovered label · real (Done)' }, corrected: false, answers: [],
      counted: true, resolution: 'Done', run: null,
    })
    const wontFix = body.leftOut.find((u) => u.key === 'BCIN-10464')
    expect(wontFix).toMatchObject({ counted: false, resolution: 'Will Not Fix', reason: { code: 'left-out-wont-fix' } })
    const rejected = body.leftOut.find((u) => u.key === 'BCIN-5')
    expect(rejected.answers).toEqual([{ field: 'facts.escapeState', to: 'rejected', reason: 'not new', at: '2026-11-18T00:00:00.000Z' }])
  })
})

describe('/api/rows for run precision', () => {
  it('a finding item has its issue id, title, feature (plan key) and run', () => {
    const body = get('/api/rows', 'run.detection.precision', [finding('I-03')])
    expect(body.pending[0]).toMatchObject({
      key: 'I-03', title: 'title I-03', feature: 'BCIN-100', run: 'BCIN-100-ios · r1', evidenceId: 'run-finding:BCIN-100-ios:r1:I-03',
      reason: { code: 'pending-no-key', text: 'no Jira key and no answer' },
    })
    expect(body.pending[0]).not.toHaveProperty('counted')
    expect(body.leftOut).toEqual([])
  })
})

describe('/api/rows for a metric without reasons', () => {
  it('still answers, with reason null and an empty leftOut', () => {
    const plan = {
      id: 'plan-scenario:BCIN-1:plan', lane: 'plan-scenario', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
      facts: { kind: 'plan', status: 'approved' }, corrections: [], verdictOverride: null,
    }
    const body = get('/api/rows', 'plan.approved', [plan])
    expect(body.hits).toHaveLength(1)
    expect(body.hits[0]).toMatchObject({ rowId: 'plan-scenario:BCIN-1:plan', reason: null, evidenceId: 'plan-scenario:BCIN-1:plan' })
    expect(body.leftOut).toEqual([])
  })
  it('an unknown metric is a 400', () => {
    expect(apiResponse('/api/rows', new URLSearchParams('metric=nope'), ledgerOf([]), '2026-11-18').status).toBe(400)
  })
})

// One mixed fixture for every rate with reasons: plan scenarios, run findings and defects on two
// features. Each group must add up to /api/results, and a left-out unit is in no other group.
const scenario = (key, caseId, facts) => ({
  id: `plan-scenario:${key}:scenario:${caseId}`, lane: 'plan-scenario', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'scenario', key, folder: key, caseId, title: `case ${caseId}`, planApproved: true, matchedBy: null, ...facts },
  corrections: [], verdictOverride: null,
})
const onFeature = (key, featureKey, facts) => defect(key, { featureKeys: [featureKey], escapeFeature: featureKey, ...facts })
const mixedRows = applyCorrections([
  scenario('BCIN-100', 'TC-01', { inDraft: true, inApproved: true, matchedBy: 'id' }),
  scenario('BCIN-100', 'TC-02', { inDraft: true, inApproved: false }),
  scenario('BCIN-100', 'TC-03', { inDraft: false, inApproved: true }),
  scenario('BCIN-100', 'TC-04', { inDraft: true, inApproved: null, planApproved: false }),
  scenario('BCIN-200', 'TC-01', { inDraft: true, inApproved: true, matchedBy: 'title' }),
  scenario('BCIN-200', 'TC-02', { inDraft: false, inApproved: true }),
  finding('I-01', { verdict: 'real' }),
  finding('I-02', { verdict: 'false-alarm' }),
  finding('I-03'),
  finding('I-04', { jiraKey: 'BCIN-1', jiraKeySource: 'issue-file' }),
  { ...finding('I-05', { feature: 'BCIN-200-web', planKey: 'BCIN-200', jiraKey: 'BCIN-404', jiraKeySource: 'filing-table' }), id: 'run-finding:BCIN-200-web:r2:I-05' },
  onFeature('BCIN-1', 'BCIN-100', { escapeState: 'ai-found', labels: ['ai-discovered'] }),
  onFeature('BCIN-2', 'BCIN-100', { escapeState: 'confirmed', missedAt: 'run' }),
  onFeature('BCIN-3', 'BCIN-100', { escapeState: 'confirmed' }),
  onFeature('BCIN-4', 'BCIN-200', { escapeState: 'confirmed', missedAt: 'plan' }),
  onFeature('BCIN-6', 'BCIN-200', { escapeState: 'ai-found', labels: ['ai-filed'], resolution: 'Will Not Fix', mergedPrs: 1 }),
  onFeature('BCIN-10464', 'BCIN-100', { escapeState: 'confirmed', missedAt: 'run', resolution: 'Will Not Fix' }),
  onFeature('BCIN-5', 'BCIN-200', { escapeState: 'candidate' }),
  onFeature('BCIN-7', 'BCIN-100', { escapeState: 'candidate' }),
], [answer('defect:BCIN-5', 'facts.escapeState', 'rejected', 'not new')])

const query = (path, text, rows) => apiResponse(path, new URLSearchParams(text), ledgerOf(rows), '2026-11-18').body
const METRICS_WITH_REASONS = ['plan.coverage.precision', 'plan.coverage.recall', 'run.detection.precision', 'run.detection.recall-observed', 'escape.recall']

describe.each([['all rows', ''], ['feature=BCIN-100', 'feature=BCIN-100']])('/api/rows groups add up (%s)', (_, filter) => {
  const results = query('/api/results', filter, mixedRows).results
  it.each(METRICS_WITH_REASONS)('%s: hits k, misses n − k, pending as /api/results; left out in no other group', (metric) => {
    const body = query('/api/rows', `metric=${metric}${filter ? `&${filter}` : ''}`, mixedRows)
    const result = results.find((r) => r.metricId === metric)
    expect([body.hits.length, body.misses.length, body.pending.length]).toEqual([result.k, result.n - result.k, result.pending])
    expect(result.n + result.pending).toBeGreaterThan(0)
    const counted = new Set([...body.hits, ...body.misses, ...body.pending].map((u) => u.rowId))
    expect(body.leftOut.filter((u) => counted.has(u.rowId))).toEqual([])
  })
})
