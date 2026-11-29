// By-function API routes (SPEC-by-function, plan task 7). Pure: apiResponse over an in-memory ledger.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { recAttempt, recStep, recordRow } from './recordRows.mjs'
import { tm } from '../metrics/taskMetricFixtures.mjs'

const AS_OF = '2026-11-30'
const source = (ref = 't') => ({ kind: 't', ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['areview-summary', 'areview-hand', 'areview-outcomes', 'jira', 'github', 'qa-test-plan', 'qa-test-run', 'qa-wdio-fix-jobs', 'qa-wdio-author', 'usage']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))

const viewOfRef = (ref) => (/reporteditor/.test(ref) ? 'ReportEditor' : 'LibraryHome') // the view the areview reader writes
const tc = (id, date, job, ref, facts) => row('pipeline-tc', `${date}:${job}:${id}`, date, { origin: 'areview', tc: id, triage: 'script', hand: null, inSummary: true, jiraKeys: [], ...facts }, { job, view: viewOfRef(ref), source: source(ref) })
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
  row('author-pr', 'repo#1', '2026-11-01', { key: 'BCIN-1140', repo: 'repo', pr: 1, merged: true, mergedAt: '2026-11-03', firstCiGreen: true, contract: [{ tc: 'BCIN-1140_01', covered: true }, { tc: 'BCIN-1140_02', covered: false }] }),
  row('plan-scenario', 'BCIN-1140:plan', '2026-11-01', { kind: 'plan', status: 'approved', key: 'BCIN-1140' }),
]
const ledger = { rows, receipts }
// The task-metric reader's receipt, for the tests that add records (the cost totals require it).
const withRecords = [...receipts, { ...receipts[0], sourceId: 'taskmetrics' }]
const get = (path, query = '') => apiResponse(path, new URLSearchParams(query), ledger, AS_OF)

// SPEC defect-verify-auto-mode B2, B3: the coverage tile's scope and its QA owner drilldown.
describe('/api/functions → defect-verify coverage by QA owner', () => {
  it('carries the scope of the latest Jira read and one row per QA owner of the eligible defects', () => {
    const team = receipts.map((r) => (r.sourceId === 'jira' ? { ...r, ownerScope: { kind: 'team', name: 'QA consumption team', owners: 13 } } : r))
    const dv = apiResponse('/api/functions', new URLSearchParams(), { rows, receipts: team }, AS_OF).body.functions.find((f) => f.id === 'defect-verify')
    expect(dv.verifyCoverage.scope).toEqual({ kind: 'team', label: 'QA consumption team (13 owners)', members: [] })
    expect(dv.verifyCoverage.owners).toEqual([
      { owner: 'no QA owner recorded', accountId: null, eligible: 2, verified: 2, coverage: 1, keys: ['BCIN-1', 'BCIN-2'], verifiedKeys: ['BCIN-1', 'BCIN-2'] },
    ])
  })

  it('a Jira receipt with no scope read only yours', () => {
    expect(get('/api/functions').body.functions.find((f) => f.id === 'defect-verify').verifyCoverage.scope).toEqual({ kind: 'you', label: 'you only' })
    expect(get('/api/functions').body.functions.find((f) => f.id === 'automation-review').verifyCoverage).toBe(undefined)
  })
})

describe('/api/functions', () => {
  const { status, body } = get('/api/functions')
  const fn = (id) => body.functions.find((f) => f.id === id)

  it('returns the five functions with their own metrics, skills, totals and turnaround', () => {
    expect(status).toBe(200)
    expect(body.functions.map((f) => f.id)).toEqual(['automation-review', 'automation-fix', 'defect-verify', 'new-feature-test', 'formal-verification', 'feature-delivery'])
    expect(fn('defect-verify').metrics.map((m) => m.metricId)).toEqual(['verify.precision', 'verify.fallback', 'verify.coverage'])
    expect(fn('defect-verify').skills.map((s) => s.key)).toEqual(['verify'])
    expect(Object.keys(fn('defect-verify').skills[0].results)).toEqual(['cost.coverage', 'cost.per-success', 'tokens.per-success', 'cost.per-run', 'time.active-per-success', 'time.active-per-run'])
    expect(fn('new-feature-test').totals.cost.metricId).toBe('cost.total:new-feature-test')
    expect(fn('automation-review').turnaround.map((t) => t.metricId)).toEqual(['turnaround.hand-verdict:areview', 'duration.per-run:areview'])
    // Review metrics only (SPEC-verify-areview-cost D3): the automation-review skills, no fix and no Grok metric.
    expect(fn('automation-review').skills.map((s) => s.key)).toEqual(['areview', 'areviewhand', 'areviewfile'])
    expect(fn('automation-review').metrics.map((m) => m.metricId).filter((id) => !id.startsWith('areview') && !id.startsWith('defect.'))).toEqual([])
  })

  // SPEC-unit-details §2.4, SPEC-records-only T39: the task-metric records behind each Spend, with their paths.
  it('each function lists the records behind its Spend', () => {
    const ref = 'defect-verify/BCIN-2/r1/metrics/BCIN-2.json'
    const record = tm('BCIN-2', { skill: 'defect-verify', type: 'defect_verification', date: '2026-11-18', costUsd: 2, jiraKey: 'BCIN-2', runId: 'r1' })
    const fns = apiResponse('/api/functions', new URLSearchParams(''), { rows: [...rows, { ...record, source: { ...record.source, ref } }], receipts: withRecords }, AS_OF).body.functions
    const rtt = fns.find((f) => f.id === 'defect-verify')
    expect(rtt.records.map((m) => [m.path, m.costUsd, m.key])).toEqual([[ref, 2, 'BCIN-2']])
    expect(rtt.totals.cost).toMatchObject({ value: 2, n: 1 })
    expect(fns.find((f) => f.id === 'new-feature-test').records).toEqual([])
  })
  // SPEC areview-tab-disclosure D3: a TC success unit has no model, so the models come from the records' attempts.
  it('Automation review skills name the models their records ran on; a rule decision (none) is no model', () => {
    const record = (key, kind, model) => ({ ...tm(key, { attempts: [{ n: 1, kind, outcome: 'ok', model, elapsed_seconds: 1, llm_cost_usd: 1 }] }), source: { ...source(`automation-review/grid/2026-11-26/metrics/${key}.json`), kind: 'taskmetrics' } })
    const extra = [record('a', 'judge', 'claude-sonnet-5-5'), record('b', 'rule', 'none'), record('c', 'hand', 'gpt-6.2-sol')]
    const area = apiResponse('/api/functions', new URLSearchParams(''), { rows: [...rows, ...extra], receipts: withRecords }, AS_OF).body.functions.find((f) => f.id === 'automation-review')
    const models = (key) => area.skills.find((s) => s.key === key).models.map((m) => m.model).filter((m) => m !== '—')
    expect(models('areview')).toEqual(['claude-sonnet-5-5'])
    expect(models('areviewhand')).toEqual(['gpt-6.2-sol'])
    expect(area.records.map((r) => r.pipeline)).toEqual(['grid', 'grid', 'grid'])
  })
  // SPEC-nft-tab-layout L5: each function and each skill carries the thinking effort of the records it counts.
  it('each function and skill carries its thinking effort summary with coverage k of n records', () => {
    const effortAttempt = (effort) => ({ n: 1, kind: 'session', outcome: 'ok', model: 'm', elapsed_seconds: 10, llm_cost_usd: 1, ...(effort ? { thinking_effort: effort } : {}) })
    const plan = tm('p1', { skill: 'qa-test-plan', type: 'plan_round', date: '2026-11-18', attempts: [effortAttempt('high/xhigh')] })
    const run = tm('r1', { skill: 'qa-test-run', type: 'test_run', date: '2026-11-18', attempts: [effortAttempt(null)] })
    const fns = apiResponse('/api/functions', new URLSearchParams(''), { rows: [...rows, plan, run], receipts: withRecords }, AS_OF).body.functions
    const nft = fns.find((f) => f.id === 'new-feature-test')
    expect(nft.effort).toEqual({ levels: ['high', 'xhigh'], k: 1, n: 2 })
    expect(nft.skills.find((s) => s.key === 'plan').effort).toEqual({ levels: ['high', 'xhigh'], k: 1, n: 1 })
    expect(nft.skills.find((s) => s.key === 'run').effort).toEqual({ levels: [], k: 0, n: 1 })
    expect(fns.find((f) => f.id === 'defect-verify').effort).toEqual({ levels: [], k: 0, n: 0 })
    expect(fns.find((f) => f.id === 'feature-delivery').effort).toBeNull()
  })
  // SPEC-verify-areview-cost §4.1, SPEC-records-only T38: Defect verify carries its cost by step from its records.
  it('Defect verify carries costSteps from its records; a backfilled record reads not recorded', () => {
    const runDir = 'defect-verify/BCIN-2/r1'
    const record = recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir, taskId: 'BCIN-2', startedAt: '2026-11-18T01:00:00Z', source: 'backfill', context: { jira_key: 'BCIN-2' }, steps: [recStep('(not recorded)', 2, { ai: null, wall: null })] })
    const fns = apiResponse('/api/functions', new URLSearchParams(''), { rows: [...rows, record], receipts }, AS_OF).body.functions
    const { costSteps } = fns.find((f) => f.id === 'defect-verify')
    expect(costSteps.steps).toEqual([expect.objectContaining({ name: '(not recorded)', runs: 1, usd: 2 })])
    expect(costSteps.runs.map((r) => [r.key, r.stepsFrom])).toEqual([['BCIN-2', 'none']])
    expect(costSteps.sessions).toEqual([])
    // New feature test has its own flat view (SPEC-plan-stage-trace §4); no qa-test-plan record here.
    expect(fns.find((f) => f.id === 'new-feature-test').costSteps.runs).toEqual([])
  })
  // SPEC-verify-areview-cost §4.4: Automation review carries its cost by stage (analyze · hand check · file).
  it('Automation review carries costSteps grouped into stages, each run with its stage', () => {
    const runDir = 'automation-review/libraryhome/2026-11-21'
    const review = recordRow({ skill: 'automation-review', taskType: 'review_run', runDir, taskId: 'review_run:lib', steps: [recStep('gather', 0.5), recStep('judge', 1)], attempts: [recAttempt(1, 'review', 1.5, { startedAt: '2026-11-21T01:00:00Z' })] })
    const triage = recordRow({ skill: 'automation-review', taskType: 'failure_triage', runDir, taskId: 'TC1', attempts: [recAttempt(1, 'hand', 1.5, { startedAt: '2026-11-21T01:00:00Z' })] })
    const fns = apiResponse('/api/functions', new URLSearchParams(''), { rows: [...rows, review, triage], receipts }, AS_OF).body.functions
    const { costSteps } = fns.find((f) => f.id === 'automation-review')
    expect(costSteps.steps.map((s) => [s.kind, s.name])).toEqual([['stage', 'analyze'], ['step', 'gather'], ['step', 'judge'], ['stage', 'hand check'], ['step', '(not recorded)']])
    expect(costSteps.runs.map((r) => [r.stage, r.runKey]).sort()).toEqual([['analyze', review.source.ref], ['hand check', `${triage.source.ref}#automation-review-hand`]])
    expect(costSteps.sessions).toEqual([])
    // SPEC D6: the review total reads task metrics (the ledger here has no taskmetrics receipt).
    expect(fns.find((f) => f.id === 'automation-review').totals.cost).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:taskmetrics', value: null })
    expect(fns.find((f) => f.id === 'defect-verify').costSteps.steps).toEqual([])
  })
  it('Defect verify is named Defect verify, and its totals are the defect-verify metric ids', () => {
    expect(fn('defect-verify')).toMatchObject({ id: 'defect-verify', name: 'Defect verify' })
    expect(fn('defect-verify').totals.cost.metricId).toBe('cost.total:defect-verify')
    expect(fn('defect-verify').totals.time.metricId).toBe('time.active-total:defect-verify')
  })
  it('defect filing is on Automation review only; New feature test reads its findings through run detection', () => {
    const count = (id) => fn(id).metrics.find((m) => m.metricId === 'defect.count')
    expect(count('automation-review')).toMatchObject({ count: 1, workflow: 'pipeline' })
    expect(fn('new-feature-test').metrics.map((m) => m.metricId)).not.toContain('defect.precision')
  })
})

// T24: an id from the query may still say rtt-verify; it reads the same as defect-verify.
describe('the old function id rtt-verify in the query', () => {
  const both = (path, query) => [get(path, query.replace('@', 'rtt-verify')), get(path, query.replace('@', 'defect-verify'))]
  it.each([
    ['/api/breakdown', 'metric=cost.total:@&dim=project'],
    ['/api/breakdown', 'metric=time.active-total:@&dim=model'],
    ['/api/rows', 'metric=cost.total:@'],
    ['/api/rows', 'metric=time.active-total:@'],
  ])('%s?%s returns the same body for the old and the new id', (path, query) => {
    const [old, current] = both(path, query)
    expect(old.status).toBe(200)
    expect(old).toEqual(current)
  })
})

describe('/api/pipelines (pipeline → job → TC)', () => {
  it('levels add up to the tab totals', () => {
    const { body } = get('/api/pipelines')
    expect(body.pipelines.map((p) => [p.key, p.tcCount, p.jobs.map((j) => [j.key, j.tcCount])])).toEqual([
      ['reporteditor', 2, [['RE_A', 2]]], ['libraryhome', 1, [['AF_B', 1]]],
    ])
    expect(body.total).toBe(3)
    const job = body.pipelines[0].jobs[0]
    expect(job.metrics['areviewhand.conclusive']).toMatchObject({ k: 1, n: 1 })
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
      expect.objectContaining({ key: 'BCIN-10818', created: '2026-11-15', status: 'To Do', resolution: null, regression: null, tcNotFound: [] }),
      expect.objectContaining({ key: 'BCIN-10705', created: '2026-11-10', status: 'Done', resolution: 'Done', regression: null, tcNotFound: ['BCIN-10482_16'] }),
    ])
  })

  it('each row carries exactly the list columns, so no other Jira field (accountId, email, description) leaks', () => {
    const KEYS = ['assignee', 'created', 'featureKeys', 'key', 'labels', 'project', 'regression', 'release', 'resolution', 'status', 'summary', 'tcNotFound', 'updated']
    get('/api/untagged').body.defects.forEach((row) => expect(Object.keys(row).sort()).toEqual(KEYS))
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

  // SPEC-unit-details §2.8: qa-test-plan, qa-test-run and qa-wdio-author cost per feature, a total, and an
  // All features row. T39: the table reads the same task-metric records as the New feature test Spend.
  it('each feature carries per-skill cost; with no record the All features row is empty, never 0', () => {
    const { body } = get('/api/features')
    expect(Object.keys(body.features[0].cost.skills)).toEqual(['qa-test-plan', 'qa-test-run', 'qa-wdio-author'])
    expect(body.all.cost.total).toEqual({ usd: null, k: 0, n: 0, shared: 0 })
  })
  it('the All features row equals the New feature test Spend, and a feature\'s cost cell agrees with its cost column', () => {
    const records = [
      tm('plan', { skill: 'qa-test-plan', type: 'plan_round', date: '2026-11-18', costUsd: 8.45, jiraKey: 'BCIN-1140', runId: 'BCIN-1140' }),
      tm('run', { skill: 'qa-test-run', type: 'test_run', date: '2026-11-18', costUsd: 99.13, jiraKey: 'BCIN-1140', runId: '20261118-0952' }),
      tm('author', { skill: 'qa-wdio-author', type: 'wdio_author_run', date: '2026-11-18', costUsd: 4, jiraKey: 'BCIN-9416', runId: 'a1' }),
    ]
    const at = (path) => apiResponse(path, new URLSearchParams(''), { rows: [...rows, ...records], receipts: withRecords }, AS_OF).body
    const spend = at('/api/functions').functions.find((f) => f.id === 'new-feature-test').totals.cost
    const body = at('/api/features')
    expect(body.all.cost.total).toEqual({ usd: 111.58, k: 3, n: 3, shared: 0 })
    expect(spend).toMatchObject({ value: expect.closeTo(111.58, 6), k: 3, n: 3 })
    const feature = body.features.find((f) => f.key === 'BCIN-1140')
    expect(feature.cost.total).toEqual({ usd: 107.58, k: 2, n: 2, shared: 0 })
    expect(feature.metrics['cost.total:new-feature-test']).toMatchObject({ value: expect.closeTo(107.58, 6), n: 2 })
  })

  it('the feature filter and the feature split are accepted by the existing routes', () => {
    expect(get('/api/results', 'feature=BCIN-1140').status).toBe(200)
    expect(get('/api/breakdown', 'metric=defect.count&dim=feature').body.groups.map((g) => g.key)).toEqual(expect.arrayContaining(['BCIN-9416', 'BCIN-1140']))
  })
})

// SPEC-nft-feature-stage §1: each feature says where its plan, run and explore work stands, and when it last moved.
describe('/api/features → stage and last activity', () => {
  const draft = [
    row('plan-scenario', 'BCFR-6864:plan', '2026-11-28', { kind: 'plan', status: 'active', statusRaw: 'skeleton', key: 'BCFR-6864', folder: 'BCFR-6864' }),
    row('plan-scenario', 'BCFR-6864:scenario:TC-01', '2026-11-28', { kind: 'scenario', key: 'BCFR-6864', folder: 'BCFR-6864', caseId: 'TC-01', inDraft: true, inApproved: null, planApproved: false }),
    row('explore-run', 'BCIN-77:20261127-073311', '2026-11-27', { key: 'BCIN-77', run: '20261127-073311', state: 'awaiting-triage', status: 'ok', liveMinutes: 12 }),
  ]
  const body = apiResponse('/api/features', new URLSearchParams(), { rows: [...rows, ...draft], receipts }, AS_OF).body
  const byKey = (key) => body.features.find((f) => f.key === key)

  it('a plan in owner review is listed with its stage and day, and stays out of Plan recall', () => {
    expect(byKey('BCFR-6864')).toMatchObject({ stage: { plan: { state: 'in-progress', label: 'skeleton', folder: 'BCFR-6864' }, run: null, explore: null }, lastActivity: '2026-11-28' })
    expect(byKey('BCFR-6864').metrics['plan.coverage.recall'].unitCount).toBe(0)
  })

  it('a feature with only an explore run is listed with its explore stage', () => {
    expect(byKey('BCIN-77').stage.explore).toEqual({ state: 'in-progress', label: 'awaiting triage', run: '20261127-073311' })
  })

  it('an approved plan reads approved; a feature with no work row has no stage and no last activity', () => {
    expect(byKey('BCIN-1140').stage.plan.state).toBe('approved')
    const escapeOnly = body.features.filter((f) => !f.lastActivity)
    escapeOnly.forEach((f) => expect(f.stage).toEqual({ plan: null, run: null, explore: null }))
  })

  it('the stage rows change no metric value', () => {
    const before = get('/api/functions').body.functions.find((f) => f.id === 'new-feature-test').metrics
    const after = apiResponse('/api/functions', new URLSearchParams(), { rows: [...rows, draft[2]], receipts }, AS_OF).body.functions.find((f) => f.id === 'new-feature-test').metrics
    expect(after.map((r) => [r.metricId, r.value, r.unitCount])).toEqual(before.map((r) => [r.metricId, r.value, r.unitCount]))
  })
})

describe('review fixes (Checkpoint C)', () => {
  it('the drill levels add up to the tab metric, not just in TC counts', () => {
    const drill = get('/api/pipelines').body
    const total = get('/api/results').body.results.find((r) => r.metricId === 'areview.coverage')
    expect(drill.pipelines.reduce((sum, p) => sum + p.metrics['areview.coverage'].n, 0)).toBe(total.n)
    expect(drill.total).toBe(total.n + total.pending)
  })

  it('a violated invariant shows as an error on the function tabs too, never a silent number', () => {
    const short = receipts.map((r) => (r.sourceId === 'jira' ? { ...r, itemsRead: 19, itemsExpected: 20 } : r))
    const body = apiResponse('/api/functions', new URLSearchParams(), { rows, receipts: short }, AS_OF).body
    expect(body.violations.map((v) => v.name)).toContain('receipt-count-parity')
    const tile = body.functions.find((f) => f.id === 'automation-review').metrics.find((m) => m.metricId === 'defect.precision')
    expect(tile).toMatchObject({ state: 'error', reason: 'INVARIANT:receipt-count-parity', value: null })
  })
})

// SPEC-nft-authentic §4.8 (T10) and §4.7 (T8): Jira display columns on every list, escapes by feature.
describe('table columns and escapes by feature (SPEC-nft-authentic §4.7, §4.8)', () => {
  const jira = { summary: 'Export <b>fails</b>', assignee: 'Ann Lee', fixVersions: ['26.04', '26.10'] }
  const escapeDefect = (key, facts) => row('defect', key, '2026-11-12', {
    labels: [], regression: 'new-feature', resolution: null, status: 'To Do', created: '2026-11-12T01:00:00.000-0400', tcIds: [],
    featureKeys: [facts.escapeFeature ?? 'BCIN-9416'], escapeFeature: 'BCIN-9416', escapeCustomer: false, ...facts,
  }, key.startsWith('BCVE') ? { project: 'BCVE' } : {})
  const extra = [
    row('defect', 'BCIN-31', '2026-11-12', { labels: ['ai-discovered', 'web'], regression: 'new-feature', workflow: 'qa-test-run', workflowBasis: 'run', tcIds: [], featureKeys: ['BCIN-9416'], status: 'To Do', resolution: null, created: '2026-11-12T01:00:00.000-0400', escapeFeature: 'BCIN-9416', escapeState: 'ai-found', ...jira }),
    escapeDefect('BCIN-32', { escapeState: 'confirmed', missedAt: 'plan' }),
    escapeDefect('BCIN-33', { escapeState: 'confirmed', missedAt: 'run', escapeCustomer: true, assignee: null }),
    escapeDefect('BCIN-34', { escapeState: 'candidate' }),
    escapeDefect('BCIN-35', { escapeState: 'rejected' }),
    escapeDefect('BCVE-36', { escapeState: 'confirmed', missedAt: 'filing', escapeFeature: 'BCVE-77' }),
    row('plan-scenario', 'BCIN-9416:plan', '2026-11-01', { kind: 'plan', status: 'approved', key: 'BCIN-9416', freezeProvenance: 'rebuilt-from-transcript' }),
    row('feature', 'BCIN-9416', '2026-10-01', { key: 'BCIN-9416', summary: 'Report export', assignee: 'Bo Chen', fixVersions: ['26.04'], status: 'In Progress', labels: ['web'], project: 'BCIN' }),
  ]
  const wide = { rows: [...rows, ...extra], receipts }
  const at = (path, query = '') => apiResponse(path, new URLSearchParams(query), wide, AS_OF).body
  const COLUMNS = ['summary', 'project', 'release', 'assignee', 'labels']

  it('the AI-defect lists carry summary, project, release, assignee and labels', () => {
    const d = at('/api/ai-defects').newFeature.find((x) => x.key === 'BCIN-31')
    expect(d).toMatchObject({ summary: 'Export <b>fails</b>', project: 'BCIN', release: ['26.04', '26.10'], assignee: 'Ann Lee', labels: ['ai-discovered', 'web'] })
  })

  it('the no-TC to-do and the verified list carry them too (verified reads the defect row)', () => {
    const untagged = at('/api/untagged').defects.find((x) => x.key === 'BCIN-10818')
    expect(untagged).toMatchObject({ summary: null, project: 'BCIN', release: [], assignee: null, labels: ['ai-filed'], featureKeys: [] })
    const verified = at('/api/verified').defects.find((x) => x.key === 'BCIN-1')
    expect(verified).toMatchObject({ project: 'BCIN', release: [], assignee: null, labels: [], status: 'Done' })
    const noDefectRow = at('/api/verified').defects.find((x) => x.key === 'BCIN-2')
    COLUMNS.forEach((c) => expect(noDefectRow).toHaveProperty(c))
    expect(noDefectRow).toMatchObject({ release: [], assignee: null })
  })

  it('the escape list carries them with the status', () => {
    const list = at('/api/functions').functions.find((f) => f.id === 'new-feature-test').escapes.list
    expect(list.find((e) => e.key === 'BCIN-33')).toMatchObject({ project: 'BCIN', release: [], assignee: 'Unassigned', labels: [], status: 'To Do', summary: null })
  })

  it('by feature: Jira columns from the feature row, null-safe without one', () => {
    const features = at('/api/features').features
    expect(features.find((f) => f.key === 'BCIN-9416')).toMatchObject({ summary: 'Report export', project: 'BCIN', release: ['26.04'], assignee: 'Bo Chen', status: 'In Progress', labels: ['web'] })
    expect(features.find((f) => f.key === 'BCIN-1140')).toMatchObject({ summary: null, project: 'BCIN', release: [], assignee: null, status: null, labels: [] })
  })

  it('by feature: AI-found real, Leaked and Escape recall per escapeFeature; Customer escapes stays escape.rate', () => {
    const f = at('/api/features').features.find((x) => x.key === 'BCIN-9416')
    expect(f).toMatchObject({ aiFoundReal: 1, leaked: 2 })
    expect(f.metrics['escape.recall']).toMatchObject({ k: 1, n: 3, pending: 1 })
    expect(f.metrics['escape.rate'].metricId).toBe('escape.rate')
  })

  it('by feature: leakedKeys lists each leaked defect (key, counted), as many as the Leaked count', () => {
    const features = at('/api/features').features
    for (const f of features) expect(f.leakedKeys).toHaveLength(f.leaked)
    const f = features.find((x) => x.key === 'BCIN-9416')
    expect(f.leakedKeys.every((k) => typeof k.key === 'string' && typeof k.counted === 'boolean')).toBe(true)
    expect([...f.leakedKeys].map((k) => k.key)).toEqual([...f.leakedKeys].map((k) => k.key).sort())
  })

  it('by feature: a Won\'t Fix confirmed escape counts in leaked with counted:false, and the feature\'s escape.recall leaves it out', () => {
    const wontFix = escapeDefect('BCIN-37', { escapeState: 'confirmed', missedAt: 'run', resolution: "Won't Fix" })
    const withWontFix = { rows: [...rows, ...extra, wontFix], receipts }
    const f = apiResponse('/api/features', new URLSearchParams(), withWontFix, AS_OF).body.features.find((x) => x.key === 'BCIN-9416')
    expect(f.leaked).toBe(3)
    expect(f.leakedKeys).toContainEqual({ key: 'BCIN-37', counted: false })
    expect(f.leakedKeys.filter((k) => k.key !== 'BCIN-37').every((k) => k.counted)).toBe(true)
    expect(f.metrics['escape.recall']).toMatchObject({ k: 1, n: 3, pending: 1 })
    const units = apiResponse('/api/rows', new URLSearchParams('metric=escape.recall&feature=BCIN-9416'), withWontFix, AS_OF).body
    expect(units.leftOut.map((u) => [u.key, u.counted])).toContainEqual(['BCIN-37', false])
    expect([...units.hits, ...units.misses, ...units.pending].map((u) => u.key)).not.toContain('BCIN-37')
  })

  it('by feature: a feature named only by escapeFeature on defect rows gets a row', () => {
    const f = at('/api/features').features.find((x) => x.key === 'BCVE-77')
    expect(f).toMatchObject({ aiFoundReal: 0, leaked: 1, project: 'BCVE' })
    expect(f.metrics['escape.recall']).toMatchObject({ k: 0, n: 1 })
  })

  it('by feature: the plan recall carries the freeze provenance (rebuilt) or null', () => {
    const features = at('/api/features').features
    expect(features.find((x) => x.key === 'BCIN-9416').freezeProvenance).toBe('rebuilt-from-transcript')
    expect(features.find((x) => x.key === 'BCIN-1140').freezeProvenance).toBeNull()
  })

  it.each(['', 'from=2026-11-01', 'to=2026-11-11'])('by feature: the Leaked column adds up to the leaked headline count (%s)', (query) => {
    const leaked = at('/api/features', query).features.reduce((sum, f) => sum + f.leaked, 0)
    const count = at('/api/functions', query).functions.find((f) => f.id === 'new-feature-test').counts.find((c) => c.id === 'new-feature-leaked')
    expect(count.value).toBe(leaked)
    if (!query) expect(leaked).toBe(3)
  })

  it('by feature: escape columns follow the span', () => {
    const f = at('/api/features', 'to=2026-11-11').features.find((x) => x.key === 'BCIN-9416')
    expect(f).toMatchObject({ aiFoundReal: 0, leaked: 0 })
  })

  it('the feature lane is never counted as a defect', () => {
    expect(at('/api/ai-defects').newFeature.map((d) => d.key)).not.toContain('BCIN-9416')
  })
})
