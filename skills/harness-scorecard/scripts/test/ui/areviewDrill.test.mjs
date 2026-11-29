// Automation review metric drills (SPEC areview-tab-disclosure D2): a metric's own units grouped by
// pipeline → job → TC, so every level adds up to the tile. Pure: apiResponse over an in-memory ledger.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'

const source = (ref = 't') => ({ kind: 't', ref, hash: null, readAt: '2026-11-16T00:00:00Z' })
const row = (lane, id, date, facts, extra = {}) => ({ id: `${lane}:${id}`, lane, date, project: 'BCIN', view: null, job: null, model: null, source: source(), facts, corrections: [], verdictOverride: null, ...extra })
const receipts = ['areview-summary', 'areview-hand', 'areview-outcomes', 'jira', 'github', 'qa-wdio-fix-jobs', 'areview-fix', 'usage']
  .map((sourceId) => ({ sourceId, status: 'ok', startedAt: 'a', finishedAt: '2026-11-16T00:00:00Z', itemsRead: 1, itemsExpected: null, quarantined: [], warnings: [], error: null }))
const tc = (id, date, job, view, facts) => row('pipeline-tc', `areview:${date}:${job}:${id}`, date, { origin: 'areview', tc: id, triage: 'script', hand: null, inSummary: true, jiraKeys: [], ...facts }, { job, view })
const rows = [
  tc('TC1_01', '2026-11-10', 'RE_A', 'ReportEditor', { hand: 'product', handAt: '2026-11-11', jiraKeys: ['BCIN-1'] }),
  tc('TC1_02', '2026-11-10', 'RE_A', 'ReportEditor', { hand: 'hand-pass', handAt: '2026-11-11' }),
  tc('TC2_01', '2026-11-10', 'RE_B', 'ReportEditor', { hand: 'fallback', handAt: '2026-11-11' }),
  tc('TC3_01', '2026-11-11', 'LH_A', 'LibraryHome', {}),
  row('defect', 'BCIN-1', '2026-11-12', { labels: ['ai-filed'], workflow: 'pipeline', workflowBasis: 'pipeline-tc', tcIds: [], resolution: 'Done', mergedPrs: 1, featureKeys: [], status: 'Done', created: '2026-11-12T01:00:00.000-0400' }),
  row('defect', 'BCIN-2', '2026-11-12', { labels: ['ai-filed'], workflow: 'pipeline', workflowBasis: 'regression-field', tcIds: [], resolution: null, mergedPrs: 0, featureKeys: [], status: 'To Do', created: '2026-11-12T01:00:00.000-0400' }),
  row('defect', 'BCIN-3', '2026-11-12', { labels: ['ai-filed'], workflow: 'qa-test-run', tcIds: [], resolution: null, mergedPrs: 0, featureKeys: [], status: 'To Do', created: '2026-11-12T01:00:00.000-0400' }),
]
const get = (query = '') => apiResponse('/api/areview-drills', new URLSearchParams(query), { rows, receipts }, '2026-11-30')
const results = () => new Map(apiResponse('/api/functions', new URLSearchParams(), { rows, receipts }, '2026-11-30').body.functions.find((f) => f.id === 'automation-review').metrics.map((m) => [m.metricId, m]))

const sumOf = (levels, field) => levels.reduce((a, l) => a + l[field], 0)

describe('/api/areview-drills', () => {
  it('has one drill per Automation review metric', () => {
    const { status, body } = get()
    expect(status).toBe(200)
    expect(Object.keys(body.drills)).toEqual(expect.arrayContaining(['areview.prod-precision', 'areviewhand.conclusive', 'defect.precision', 'defect.count']))
  })

  it('every level adds up to the tile: pipelines to the total, jobs to their pipeline, TCs to their job', () => {
    const tile = results().get('areviewhand.conclusive')
    const drill = get().body.drills['areviewhand.conclusive']
    expect([drill.total.k, drill.total.n]).toEqual([tile.k, tile.n])
    expect([sumOf(drill.pipelines, 'k'), sumOf(drill.pipelines, 'n')]).toEqual([tile.k, tile.n])
    drill.pipelines.forEach((p) => {
      expect([sumOf(p.jobs, 'k'), sumOf(p.jobs, 'n'), sumOf(p.jobs, 'pending')]).toEqual([p.k, p.n, p.pending])
      p.jobs.forEach((j) => expect(j.units.filter((u) => u.hit === true).length).toBe(j.k))
    })
  })

  it('a TC unit carries its TC, day, outcome, hand verdict and an evidence id', () => {
    const drill = get().body.drills['areviewhand.conclusive']
    const re = drill.pipelines.find((p) => p.key === 'reporteditor')
    expect(re.jobs.map((j) => j.key)).toEqual(['RE_A', 'RE_B'])
    const unit = re.jobs[0].units.find((u) => u.key === 'TC1_01')
    expect(unit).toMatchObject({ key: 'TC1_01', tc: 'TC1_01', date: '2026-11-10', hit: true, hand: 'product', jiraKeys: ['BCIN-1'] })
    expect(unit.evidenceId).toBe('pipeline-tc:areview:2026-11-10:RE_A:TC1_01')
  })

  it('a defect sits under the pipeline and job of the TC that names it; the pipeline workflow only', () => {
    const drill = get().body.drills['defect.count']
    expect(drill.total.n).toBe(2)
    const placed = drill.pipelines.flatMap((p) => p.jobs.flatMap((j) => j.units.map((u) => [p.key, j.key, u.key, u.tc])))
    expect(placed).toEqual(expect.arrayContaining([['reporteditor', 'RE_A', 'BCIN-1', 'TC1_01'], ['(no pipeline TC)', '—', 'BCIN-2', null]]))
    expect(placed.map((p) => p[2])).not.toContain('BCIN-3')
  })

  it('follows the page filter', () => {
    const drill = get('from=2026-11-11&to=2026-11-11').body.drills['areview.coverage']
    expect(drill.pipelines.map((p) => p.key)).toEqual(['libraryhome'])
  })
})
