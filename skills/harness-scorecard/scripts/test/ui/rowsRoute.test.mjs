// /api/rows?metric= returns the units behind a rate in four groups, each with its reason
// (SPEC-data-accuracy §4.5). Pure.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'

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
    const body = get('/api/rows', 'run.detection.precision', [finding('I-03', { inProgress: false, runState: 'finished' })])
    expect(body.pending[0]).toMatchObject({
      key: 'I-03', title: 'title I-03', feature: 'BCIN-100', run: 'BCIN-100-ios · r1', evidenceId: 'run-finding:BCIN-100-ios:r1:I-03',
      reason: { code: 'pending-no-key', text: 'no Jira key and no filing decision · asked in Needs your input from 2026-11-08 ("Which Jira defect is this?")', due: '2026-11-08' },
    })
    expect(body.pending[0]).not.toHaveProperty('counted')
    expect(body.leftOut).toEqual([])
  })
})

describe('/api/rows for a metric without reasons', () => {
  it('still answers, with the plan status as the reason and an empty leftOut', () => {
    const plan = {
      id: 'plan-scenario:BCIN-1:plan', lane: 'plan-scenario', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
      facts: { kind: 'plan', status: 'approved' }, corrections: [], verdictOverride: null,
    }
    const body = get('/api/rows', 'plan.approved', [plan])
    expect(body.hits).toHaveLength(1)
    expect(body.hits[0]).toMatchObject({ rowId: 'plan-scenario:BCIN-1:plan', reason: { code: 'approved', text: 'plan status approved' }, evidenceId: 'plan-scenario:BCIN-1:plan' })
    expect(body.leftOut).toEqual([])
  })
  // SPEC-unit-details §1 N1: the Evidence button is offered only where the server builds a bundle.
  it('a unit whose row has no evidence bundle (an escape with no defect row) gets evidenceId null', () => {
    const escape = {
      id: 'escape:BCIN-1', lane: 'escape', date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source,
      facts: { escape: true, escapeBasis: 'label', feature: 'BCIN-100', aiClaimed: false }, corrections: [], verdictOverride: null,
    }
    const plan = { ...escape, id: 'plan-scenario:BCIN-100:plan', lane: 'plan-scenario', facts: { kind: 'plan', key: 'BCIN-100', folder: 'BCIN-100' } }
    const body = apiResponse('/api/rows', new URLSearchParams('metric=escape.rate'), ledgerOf([escape, plan]), '2026-11-18').body
    expect([...body.hits, ...body.misses, ...body.pending].map((u) => u.evidenceId)).toEqual([null])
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

// Every verify unit is named like a defect: its key, the defect's summary and its features
// (SPEC-unit-details §1 R3b), and says why (metrics/verify.mjs).
describe('/api/rows for verify units', () => {
  const verify = (key, facts) => ({
    id: `verify:${key}`, lane: 'verify', date: '2026-11-12', project: 'BCIN', view: null, job: null, model: null, source,
    facts: { label: 'pass', labelName: 'ai-verify-pass', labelAt: '2026-11-12T01:00:00.000Z', labelDateBasis: 'changelog', reopened: false, eligible: true, featureKeys: ['BCIN-100', 'BCIN-200'], ...facts },
    corrections: [], verdictOverride: null,
  })
  const rows = [verify('BCIN-1'), verify('BCIN-2', { featureKeys: [] }), defect('BCIN-1', {})]
  it('names the defect, its features and the reason; a verify without a defect row has no title', () => {
    const body = get('/api/rows', 'verify.coverage', rows)
    expect(body.hits.map((u) => [u.key, u.title, u.feature, u.reason.code, u.evidenceId])).toEqual([
      ['BCIN-1', 'summary BCIN-1', 'BCIN-100, BCIN-200', 'eligible-verified', 'verify:BCIN-1'],
      ['BCIN-2', null, null, 'eligible-verified', 'verify:BCIN-2'],
    ])
  })
})

// Plan, customer-escape, author and discovery-coverage units are named too (SPEC-unit-details §1 N2,
// N3b): key, title (the defect's or feature's summary) and feature.
describe('/api/rows names plan, escape, author and defect units', () => {
  const base = (id, lane, facts) => ({ id, lane, date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null })
  const feature = base('feature:BCIN-100', 'feature', { summary: 'Feature one hundred' })
  const units = (metric, rows) => { const b = get('/api/rows', metric, rows); return [...b.hits, ...b.misses, ...b.pending, ...b.leftOut] }
  const names = (list) => list.map((u) => [u.key, u.title, u.feature, u.run ?? null])

  it('a plan: the feature key, the feature title and the plan folder', () => {
    const plan = base('plan-scenario:BCIN-100-web:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-100', folder: 'BCIN-100-web', status: 'approved', statusRaw: 'approved', caseCount: 3 })
    expect(names(units('plan.approved', [plan, feature]))).toEqual([['BCIN-100', 'Feature one hundred', 'BCIN-100-web', null]])
  })
  it('a customer-escape unit: the defect key, its summary and its feature', () => {
    const escape = base('escape:BCIN-1', 'escape', { escape: true, escapeBasis: 'label', feature: 'BCIN-100', aiClaimed: false })
    const plan = base('plan-scenario:BCIN-100:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-100', folder: 'BCIN-100' })
    expect(names(units('escape.rate', [escape, defect('BCIN-1', {}), plan]))).toEqual([['BCIN-1', 'summary BCIN-1', 'BCIN-100', null]])
  })
  it('an author unit: the PR, the feature title and the feature, with the run', () => {
    const author = base('author-pr:org/repo#25557', 'author-pr', { key: 'BCIN-100', runId: 'r2', repo: 'org/repo', pr: 25557, merged: true, contract: [] })
    expect(names(units('author.first-ci-green', [author, feature]))).toEqual([['org/repo#25557', 'Feature one hundred', 'BCIN-100', 'r2']])
  })
  it('a contract unit is named by its TC and purpose (SPEC-unit-details §2.6)', () => {
    const author = base('author-pr:org/repo#25557', 'author-pr', { key: 'BCIN-100', runId: 'r2', repo: 'org/repo', pr: 25557, merged: true,
      contract: [{ tc: 'BCIN-100_03', purpose: 'Rename a setting', specPath: 'tests/a.spec.js', covered: true, coveredBy: 'org/repo#25557' }] })
    expect(names(units('author.contract-coverage', [author, feature]))).toEqual([['BCIN-100_03', 'Rename a setting', 'BCIN-100', 'r2']])
  })
  it('a note on one contract TC shows only under that TC; a row note only on units that are the whole row', () => {
    const author = base('author-pr:org/repo#25557', 'author-pr', { key: 'BCIN-100', runId: 'r2', repo: 'org/repo', pr: 25557, merged: true,
      contract: ['BCIN-100_01', 'BCIN-100_02'].map((tc) => ({ tc, purpose: tc, specPath: 'a', covered: true, coveredBy: 'org/repo#25557' })) })
    const noted = applyCorrections([author], [
      { id: 'n-1', rowId: author.id, field: 'note', note: 'about TC 2', detail: 'BCIN-100_02', actor: 'owner', at: '2026-11-18T10:00:00.000Z' },
      { id: 'n-2', rowId: author.id, field: 'note', note: 'about the PR', actor: 'owner', at: '2026-11-18T10:01:00.000Z' },
    ])
    const tcs = units('author.contract-coverage', noted)
    expect(tcs.map((u) => [u.key, u.noteDetail, u.notes.map((n) => n.note)])).toEqual([['BCIN-100_01', 'BCIN-100_01', []], ['BCIN-100_02', 'BCIN-100_02', ['about TC 2']]])
    expect(units('author.merged', noted).map((u) => u.notes.map((n) => n.note))).toEqual([['about the PR']])
  })
  it('a defect with no escape feature falls back to its feature keys', () => {
    const owned = defect('BCIN-9', { escapeFeature: null, featureKeys: ['BCIN-100', 'BCIN-200'], onOwnedFeature: true, aiClaimed: false })
    expect(names(units('defect.discovery-coverage', [owned]))).toEqual([['BCIN-9', 'summary BCIN-9', 'BCIN-100, BCIN-200', null]])
  })
})

// Customer escapes list only the escapes, each opening its defect's evidence, with the population as
// a Jira filter (SPEC-unit-details §1 N4, §2.2).
describe('/api/rows for escape.rate: hits only with a JQL', () => {
  const base = (id, lane, facts) => ({ id, lane, date: '2026-11-01', project: 'BCIN', view: null, job: null, model: null, source, facts, corrections: [], verdictOverride: null })
  const escape = (key, hit) => base(`escape:${key}`, 'escape', { escape: hit, escapeBasis: hit ? 'label' : null, feature: 'BCIN-100', aiClaimed: false })
  const rows = [escape('BCIN-1', true), escape('BCIN-2', false), escape('BCIN-3', false), defect('BCIN-1', {}),
    base('plan-scenario:BCIN-100:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-100', folder: 'BCIN-100', status: 'approved' })]
  it('returns the escapes with their defect evidence, a not-listed line and the population JQL', () => {
    const body = get('/api/rows', 'escape.rate', rows)
    expect(body.hits.map((u) => [u.key, u.title, u.evidenceId])).toEqual([['BCIN-1', 'summary BCIN-1', 'defect:BCIN-1']])
    expect([body.misses, body.pending]).toEqual([[], []])
    expect(body.display).toMatchObject({ hitsLabel: 'Customer escapes', notListed: { count: 2, text: 'defects with no customer escape, not listed' } })
    expect(body.display.population.jql).toBe('issuetype = Defect AND created >= "2026-10-01" AND (parent in (BCIN-100) OR issue in linkedIssues("BCIN-100")) ORDER BY created DESC')
    expect(body.display.population.note).toMatch(/Jira’s count may differ/)
  })
  it('with a feature filter, the JQL names that feature only (code review 2026-11-18)', () => {
    const more = [...rows, base('plan-scenario:BCIN-200:plan', 'plan-scenario', { kind: 'plan', key: 'BCIN-200', folder: 'BCIN-200', status: 'approved' })]
    const body = apiResponse('/api/rows', new URLSearchParams('metric=escape.rate&feature=BCIN-200'), ledgerOf(more), '2026-11-18').body
    expect(body.display.population.jql).toContain('parent in (BCIN-200)')
  })
})

// "AI fell back to a person" lists only the blocks; the decided ones are one count line
// (SPEC-unit-details §2.2, R3).
describe('/api/rows for verify.fallback: hits only', () => {
  const verify = (key, label) => ({
    id: `verify:${key}`, lane: 'verify', date: '2026-11-12', project: 'BCIN', view: null, job: null, model: null, source,
    facts: { label, labelName: null, labelAt: '2026-11-12T01:00:00.000Z', labelDateBasis: 'changelog', reopened: false, eligible: false, featureKeys: [] },
    corrections: [], verdictOverride: null,
  })
  it('returns the blocks, no misses, and a not-listed line for the rest', () => {
    const body = get('/api/rows', 'verify.fallback', [verify('BCIN-1', 'block'), verify('BCIN-2', 'pass'), verify('BCIN-3', 'fail')])
    expect(body.hits.map((u) => u.key)).toEqual(['BCIN-1'])
    expect([body.misses, body.pending]).toEqual([[], []])
    expect(body.display).toEqual({ hitsLabel: 'Handed to a person (block)', notListed: { count: 2, text: 'decided by the AI (pass or fail), not listed' } })
  })
  it('with no block, the hit group is empty and the line still counts the rest', () => {
    const body = get('/api/rows', 'verify.fallback', [verify('BCIN-2', 'pass')])
    expect(body.hits).toEqual([])
    expect(body.display.notListed.count).toBe(1)
  })
  it('other metrics carry no display block', () => {
    expect(get('/api/rows', 'verify.coverage', [verify('BCIN-2', 'pass')])).not.toHaveProperty('display')
  })
  // SPEC defect-verify-verdicts V1.5: the not-testable rate lists only its not-testable defects.
  it('verify.not-testable lists only the not-testable labels', () => {
    const body = get('/api/rows', 'verify.not-testable', [verify('BCIN-4', 'not-testable'), verify('BCIN-2', 'pass'), verify('BCIN-1', 'block')])
    expect(body.hits.map((u) => u.key)).toEqual(['BCIN-4'])
    expect(body.display).toEqual({ hitsLabel: 'Not AI-testable', notListed: { count: 2, text: 'in the AI\'s scope (pass, fail or block), not listed' } })
  })
})
