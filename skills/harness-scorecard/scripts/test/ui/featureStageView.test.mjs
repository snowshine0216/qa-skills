// New feature test → By feature: the Stage and Last activity columns and the pending cost cells
// (SPEC-nft-feature-stage §3, D3, D4). Pure HTML over a hand-built /api/features body.
import { describe, expect, it } from 'vitest'
import { featureSection } from '../../../ui/js/render/fnFeatures.js'
import { stageCell, stageOrder } from '../../../ui/js/render/featureStage.js'

const empty = { usd: null, k: 0, n: 0, shared: 0 }
const metric = { kind: 'rate', state: 'ok', value: null, unitCount: 0 }
const METRIC_IDS = ['plan.coverage.recall', 'run.detection.precision', 'author.merged', 'author.contract-coverage', 'escape.recall', 'escape.rate', 'time.active-total:new-feature-test']
const feature = (key, stage, lastActivity, cost = {}) => ({
  key, summary: key, project: key.split('-')[0], release: [], assignee: null, status: 'In Progress', labels: [],
  metrics: Object.fromEntries(METRIC_IDS.map((id) => [id, metric])), models: [], units: 0, aiFoundReal: 0, leaked: 0, leakedKeys: [], freezeProvenance: null,
  cost: { skills: { 'qa-test-plan': cost.plan ?? empty, 'qa-test-run': cost.run ?? empty, 'qa-wdio-author': empty }, total: empty },
  stage: { plan: null, run: null, explore: null, ...stage }, lastActivity,
})
const draftPlan = { plan: { state: 'in-progress', label: 'skeleton', folder: 'BCFR-6864' } }
const body = (features) => ({ features, all: { cost: { total: empty, skills: {} } } })
const tableOf = (features) => featureSection(body(features), {}, null)
const rowOf = (html, key) => html.split('<tr').find((tr) => tr.includes(`>${key}<br>`)) ?? ''

describe('stageCell', () => {
  it('one chip per stage the feature has, toned by state', () => {
    const html = stageCell({ ...draftPlan, run: { state: 'finished', label: 'finished', run: 'r' }, explore: { state: 'in-progress', label: 'awaiting triage', run: 'x' } })
    expect(html).toContain('<span class="chip chip-pending">Plan · skeleton</span>')
    expect(html).toContain('<span class="chip chip-ok">Run · finished</span>')
    expect(html).toContain('<span class="chip chip-pending">Explore · awaiting triage</span>')
  })

  it('approved and triaged are ok; abandoned and stopped are blocked; nothing is a dash', () => {
    expect(stageCell({ plan: { state: 'approved', label: 'approved' } })).toContain('chip-ok')
    expect(stageCell({ explore: { state: 'triaged', label: 'triaged' } })).toContain('chip-ok')
    expect(stageCell({ plan: { state: 'abandoned', label: 'superseded' } })).toContain('chip-block')
    expect(stageCell({ explore: { state: 'stopped', label: 'invalid' } })).toContain('chip-block')
    expect(stageCell({ plan: null, run: null, explore: null })).toBe('<span class="muted">—</span>')
    expect(stageCell(undefined)).toBe('<span class="muted">—</span>')
  })

  it('escapes the label', () => {
    expect(stageCell({ plan: { state: 'in-progress', label: '<b>' } })).toContain('Plan · &lt;b&gt;')
  })
})

describe('By feature table', () => {
  it('has Stage and Last activity columns, sortable', () => {
    const html = tableOf([feature('BCFR-6864', draftPlan, '2026-11-28')])
    expect(html).toContain('data-sort-column="stage">Stage</button>')
    expect(html).toContain('data-sort-column="lastActivity">Last activity</button>')
    expect(rowOf(html, 'BCFR-6864')).toContain('Plan · skeleton')
    expect(rowOf(html, 'BCFR-6864')).toContain('<td class="num feature-day">2026-11-28</td>')
  })

  it('a plan still in owner review with no record shows its plan cost as pending', () => {
    const html = rowOf(tableOf([feature('BCFR-6864', draftPlan, '2026-11-28')]), 'BCFR-6864')
    expect(html).toContain('title="Written when owner review closes">pending</span>')
  })

  it('a running or paused run with no record shows its run cost as pending; a recorded cost stands', () => {
    const paused = { run: { state: 'in-progress', label: 'paused', run: 'r' } }
    expect(rowOf(tableOf([feature('BCIN-9', paused, '2026-11-20')]), 'BCIN-9')).toContain('title="Written when the run finishes or pauses">pending</span>')
    const priced = feature('BCIN-9', { ...paused, ...draftPlan }, '2026-11-20', { plan: { usd: 4.1, k: 1, n: 1, shared: 0 } })
    const html = rowOf(tableOf([priced]), 'BCIN-9')
    expect(html).toContain('$4.10')
    expect(html.match(/>pending</g)).toHaveLength(1)
  })

  it('AI time with no record reads pending while the plan or run is in progress, not the long no-records note', () => {
    const f = feature('BCFR-6864', draftPlan, '2026-11-28')
    const html = rowOf(tableOf([{ ...f, metrics: { ...f.metrics, 'time.active-total:new-feature-test': { kind: 'total', state: 'unavailable', reason: 'NO_TASK_METRICS', value: null, unitCount: 0 } } }]), 'BCFR-6864')
    expect(html).not.toContain('No task metrics yet')
    expect(html.match(/>pending</g)).toHaveLength(2)
  })

  it('a finished or approved feature with no record keeps the dash, not pending', () => {
    const html = rowOf(tableOf([feature('BCIN-5', { plan: { state: 'approved', label: 'approved' }, run: { state: 'finished', label: 'finished' } }, '2026-11-02')]), 'BCIN-5')
    expect(html).not.toContain('pending')
  })

  it('the Stage sort puts work in progress first', () => {
    const rows = [feature('A-1', { plan: { state: 'approved', label: 'approved' } }, '2026-11-01'), feature('B-1', draftPlan, '2026-11-01'), feature('C-1', {}, null)]
    expect(rows.map(stageOrder)).toEqual([1, 0, null])
  })
})
