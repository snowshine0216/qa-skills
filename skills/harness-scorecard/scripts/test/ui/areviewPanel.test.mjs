// The Automation review tab's progressive disclosure (SPEC areview-tab-disclosure D1-D3). Pure render over the
// real /api routes of an in-memory ledger.
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { recordAttemptRows } from '../../../ui/js/render/areviewRecords.js'
import { paintKeepingFolds } from '../../../ui/js/folds.js'

const source = (ref = 't', kind = 't') => ({ kind, ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['areview-summary', 'areview-hand', 'areview-outcomes', 'jira', 'github', 'qa-wdio-fix-jobs', 'areview-fix', 'usage', 'taskmetrics']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const tc = (id, job, view, facts) => row('pipeline-tc', `areview:2026-11-10:${job}:${id}`, '2026-11-10', { origin: 'areview', tc: id, triage: 'possible-prod', hand: null, inSummary: true, jiraKeys: [], ...facts }, { job, view })
const attempt = (n, kind, model, usd) => ({ n, kind, outcome: 'ok', model, elapsed_seconds: 30, llm_cost_usd: usd })
const record = (key, pipeline, attempts) => row('task-metric', `automation-review:${key}`, '2026-11-10', {
  skill: 'automation-review', taskType: 'failure_triage', pipeline, runId: `${pipeline}:2026-11-10`, tcId: key, attempt: attempts.length, attempts,
  costUsd: attempts.reduce((a, x) => a + x.llm_cost_usd, 0), costSource: 'transcript', elapsedSeconds: 60, humanMinutes: 0,
}, { source: source(`automation-review/${pipeline}/2026-11-10/metrics/${key}.json`, 'taskmetrics'), model: attempts[0].model })
const rows = [
  tc('TC1_01', 'RE_A', 'ReportEditor', { hand: 'product', handAt: '2026-11-11' }),
  tc('TC2_01', 'LH_A', 'LibraryHome', { triage: 'script' }),
  record('TC1_01', 'reporteditor', [attempt(1, 'judge', 'claude-sonnet-5-5', 0.2), attempt(2, 'judge-repair', 'claude-sonnet-5-5', 0.1), attempt(3, 'hand', 'claude-sonnet-5-5', 0.4)]),
  record('TC2_01', 'libraryhome', [attempt(1, 'rule', 'no-llm', 0)]),
]
const ledger = { rows, receipts }
const get = (path) => apiResponse(path, new URLSearchParams(), ledger, '2026-11-30').body
const fn = get('/api/functions').functions.find((f) => f.id === 'automation-review')
const extras = () => ({ drills: get('/api/areview-drills'), untagged: get('/api/untagged'), aiDefects: get('/api/ai-defects'), tcFail: get('/api/tc-fail-frequency') })
const mount = (html) => { document.body.innerHTML = html; return document.body }
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim()

describe('Automation review: top counts (D1)', () => {
  it('reads Defects AI discovered, Jobs reviewed, Hand repros done (by TC), in that order', () => {
    const labels = [...mount(functionPanel(fn, extras())).querySelectorAll('.fn-counts dt')].map(text)
    expect(labels).toEqual(['Defects AI discovered', 'Jobs reviewed', 'Hand repros done (by TC)'])
  })
})

describe('Automation review: focus metrics and folds (D2)', () => {
  const body = () => mount(functionPanel(fn, extras()))
  const section = (b, i) => b.querySelector(`[aria-labelledby="h-automation-review-${i}"]`)
  const focusIds = (s) => [...s.querySelectorAll(':scope > .focus-list > .focus-row .tile-head span:first-child')].map(text)

  it('each section shows its two focus metrics with a drill; the others wait in one closed More fold', () => {
    const b = body()
    expect(focusIds(section(b, 0))).toEqual(['areview.prod-precision', 'areview.prod-recall-observed'])
    expect(focusIds(section(b, 1))).toEqual(['areviewhand.conclusive', 'areviewhand.product-recall-observed'])
    expect(focusIds(section(b, 2))).toEqual(['defect.precision', 'defect.count'])
    const more = section(b, 1).querySelector(':scope > details.more-metrics')
    expect(more.open).toBe(false)
    expect([...more.querySelectorAll('.metric-row .tile-head span:first-child')].map(text)).toEqual(['areviewhand.product-precision', 'areviewhand.blocked-by-scope'])
    expect(section(b, 0).querySelectorAll(':scope > details.more-metrics .metric-row')).toHaveLength(8)
  })

  it('a drill opens pipeline → job → TC, every level closed by default', () => {
    const drill = section(body(), 1).querySelector('.focus-row .mdrill')
    const pipeline = drill.querySelector('details.mdrill-pipeline')
    expect(pipeline.open).toBe(false)
    expect(text(pipeline.querySelector('summary'))).toContain('reporteditor')
    const job = pipeline.querySelector('details.mdrill-job')
    expect(text(job.querySelector('summary'))).toContain('RE_A')
    expect(text(job.querySelector('tbody'))).toContain('TC1_01')
    expect(job.querySelector('[data-evidence]')).not.toBeNull()
  })

  it('the defect lists fold away under Defect filing', () => {
    const lists = section(body(), 2).querySelector(':scope > details.more-metrics[data-fold^="lists"]')
    expect(lists.open).toBe(false)
    expect(lists.querySelector('#h-untagged')).not.toBeNull()
  })

  it('the old By pipeline and Review metrics by pipeline tables are gone; TC fail frequency closes the tab', () => {
    const b = body()
    expect(b.querySelector('#h-by-pipeline, #h-review-pipelines, #h-cost-pipelines')).toBeNull()
    expect(text([...b.querySelectorAll('h2')].at(-1))).toMatch(/^TC fail frequency/)
  })
})

describe('Automation review: cost · time · model (D3)', () => {
  it('names the models the records ran on, not "no model recorded"', () => {
    const models = [...mount(functionPanel(fn, extras())).querySelectorAll('.stat')].find((s) => text(s.querySelector('.stat-label')) === 'Models')
    expect(text(models)).toContain('claude-sonnet-5-5')
    expect(text(models)).not.toContain('none')
    expect(text(models)).not.toContain('no-llm')
  })

  it('the cost block holds By pipeline, then the records, then Per skill, then Turnaround', () => {
    const cost = mount(functionPanel(fn, extras())).querySelector('[aria-labelledby="h-automation-review-cost"]')
    const order = [...cost.querySelectorAll('h3.sub-head, details[data-fold="records"] > summary')].map(text)
    expect(order).toEqual(['By pipeline', 'Records behind this (2 records · 4 attempts)', 'Per skill', 'Turnaround'])
    const pipelines = [...cost.querySelectorAll('.pipeline-cost-table tbody th')].map((th) => th.childNodes[0].textContent)
    expect(pipelines[0]).toBe('All pipelines')
    expect(cost.querySelector('[data-set-filter="areview-records"][data-value="reporteditor"]')).not.toBeNull()
  })

  it('records split into attempt rows with their stage and first or retry', () => {
    expect(recordAttemptRows(fn.records).map((r) => [r.pipeline, r.subject, r.stage, r.attempt, r.kind])).toEqual([
      ['libraryhome', 'TC2_01', 'analyze', 'first', 'rule'],
      ['reporteditor', 'TC1_01', 'analyze', 'first', 'judge'],
      ['reporteditor', 'TC1_01', 'analyze', 'retry', 'judge-repair'],
      ['reporteditor', 'TC1_01', 'hand check', 'first', 'hand'],
    ])
  })

  // Issue #1307: a same-day re-run keeps its record row, and its attempts are retries of the base run's.
  it('a re-run record keeps its rows, marked re-run, and its attempts retry the base run of the same TC', () => {
    const base = record('TC9_01', 'grid', [attempt(1, 'judge', 'm', 1), attempt(2, 'judge-repair', 'm', 2)])
    const again = { ...record('TC9_01-2', 'grid', [attempt(1, 'judge', 'm', 4)]), id: 'task-metric:automation-review:TC9_01-rerun' }
    const rerun = { ...again, facts: { ...again.facts, tcId: 'TC9_01', runId: 'grid:2026-11-10-2' } }
    const api = apiResponse('/api/functions', new URLSearchParams(), { rows: [base, rerun], receipts }, '2026-11-30').body
    const records = api.functions.find((f) => f.id === 'automation-review').records
    expect(records).toHaveLength(2)
    expect(recordAttemptRows(records).map((r) => [r.run, r.attempt, r.kind, r.rerun])).toEqual([
      ['grid:2026-11-10', 'first', 'judge', false],
      ['grid:2026-11-10', 'retry', 'judge-repair', false],
      ['grid:2026-11-10-2', 'retry', 'judge', true],
    ])
    expect(text(mount(functionPanel({ ...fn, records }, extras())).querySelector('.areview-records-table tbody'))).toContain('re-run of grid:2026-11-10')
    const otherJob = recordAttemptRows(records.map((r, i) => (i === 1 ? { ...r, job: 'OTHER' } : r)))
    expect(otherJob.find((r) => r.rerun).attempt).toBe('first')
  })

  it('the records table filters by pipeline and pages by 10', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...fn.records[0], rowId: `r${i}` }))
    const html = functionPanel({ ...fn, records: many }, extras(), { filters: { 'areview-records': { stage: 'analyze' } } })
    const b = mount(html)
    expect(b.querySelector('select[data-table="areview-records"][data-column="pipeline"]')).not.toBeNull()
    expect(b.querySelectorAll('.areview-records-table tbody tr')).toHaveLength(10)
    expect(text(b.querySelector('[data-page-table="areview-records"]').closest('nav'))).toContain('Page 1 of')
  })
})

describe('paintKeepingFolds', () => {
  it('reopens the folds that were open, and the extra ones asked for', () => {
    const root = document.createElement('div')
    root.innerHTML = '<details data-fold="a" open></details><details data-fold="b"></details><details data-fold="c"></details>'
    paintKeepingFolds(root, '<details data-fold="a"></details><details data-fold="b"></details><details data-fold="c"></details>', ['c'])
    expect([...root.querySelectorAll('details')].map((d) => d.open)).toEqual([true, false, true])
  })
})
