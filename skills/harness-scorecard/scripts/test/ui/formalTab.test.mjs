// The Formal verification tab's data (SPEC-scorecard-formal-tab §3): per-plan funnels, PBT runs, the plan
// runs' cost by step, the same-key side by side and the base surfaces. Pure, over the fixture rows the
// formal reader writes plus plain run-cost rows.
import { rmSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFormal } from '../../lib/readers/formal/index.mjs'
import { formalTab } from '../../lib/ui/formalTab.mjs'
import { READ_AT, formalRoot, outputOf, registryDirOf } from '../readers/formal/fixtureRoot.mjs'

const MIN = 60_000
const step = (name, usd, aiMs, extra = {}) => ({ name, usd, aiMs, wallMs: aiMs, gateWaitMs: 0, tokens: { input: usd * 1000, output: 0 }, ...extra })
const runCost = (session, folder, stepsFrom, steps, totals) => ({
  id: `run-cost:claude:${session}:qa-test-plan/${folder}`, lane: 'run-cost', date: '2026-11-24', project: null, view: null, job: null, model: null,
  source: { kind: 'usage-claude', ref: 'r', hash: null, readAt: READ_AT }, corrections: [],
  facts: { skill: 'qa-test-plan', runDir: `qa-test-plan/${folder}`, sessionId: session, stepsFrom, steps, totals },
})
const session = (id, runDir, costUsd, activeMs) => ({
  id: `session-usage:claude:${id}`, lane: 'session-usage', date: '2026-11-17', project: null, view: null, job: null, model: null,
  source: { kind: 'usage-claude', ref: 'r', hash: null, readAt: READ_AT }, corrections: [],
  facts: { status: 'reported', costUsd, activeMs, runs: [{ skill: 'qa-test-plan', runDir }] },
})
const PILOT_STEPS = [
  step('sources', 1.25, 15 * MIN), step('draft', 2.5, 30 * MIN), step('model-author', 3.25, 28 * MIN), step('model-run', 0.5, 8 * MIN),
  step('model-author', 1.5, 14 * MIN), step('coverage', 0.75, 9 * MIN), step('freeze', 0.25, 4 * MIN), step('owner-review', 0, 0, { gateWaitMs: 70 * MIN, wallMs: 0 }),
]

describe('formalTab', () => {
  let root, tab
  beforeAll(() => {
    root = formalRoot()
    const rows = readFormal({ outputRoot: outputOf(root), registryDir: registryDirOf(root), readAt: READ_AT }).rows
    const costs = [runCost('s1', 'BCIN-6386-formal', 'trace', PILOT_STEPS, { usd: 10, aiMs: 108 * MIN, tokens: { input: 10_000 } }), session('old', 'qa-test-plan/BCIN-6386', 6.4, 52 * MIN)]
    tab = { ...formalTab([...rows, ...costs], { filter: {} }), rawRows: [...rows, ...costs] }
  })
  afterAll(() => rmSync(root, { recursive: true, force: true }))

  it('one funnel per model plan: states → arrows → covered and not tested → results → where they went', () => {
    expect(tab.plans.map((p) => p.folder)).toEqual(['BCIN-6386-formal'])
    expect(tab.plans[0].funnel).toEqual({
      states: 214772, statesGenerated: 1284310, arrows: 46, covered: 38, notTested: 6, unmapped: 2, results: 6,
      went: { question: 1, alignment: 1, case: 1, backlog: 2, none: 1 },
    })
  })

  it('beside each funnel: TLC machine time over its runs and the able-to-fail outcome', () => {
    // featureRulesBroken: both rules the copy broke are feature rules (neither is a base cfg INVARIANT).
    expect(tab.plans[0].tlc).toEqual({ runs: 3, machineMs: 81000 + 52000 + 107000, coverageMs: 18400, ableToFail: { hit: true, code: 'broke-feature-rule', rules: ['INV_RemoveFromReportGone', 'INV_XRemovesOnlyFromGrid'] } })
  })

  it('each model plan: the heatmap over its coverage.md arrows, the old plan read at freeze and final', () => {
    const { heatmap } = tab.plans[0].model
    expect(heatmap.compare).toEqual({ against: 'BCIN-6386', at: '2026-11-25T06:10:00Z', unmatched: 0 })
    expect(heatmap.tiles).toEqual({
      frozen: { arrows: 3, model: 2, old: 1, both: 1, neither: 1 },
      final: { arrows: 3, model: 2, old: 2, both: 1, neither: 0 },
    })
    expect(heatmap.rows.map((r) => r.from)).toEqual(['Editor live, setting remove-from-grid', 'Editor live, setting remove-from-report'])
  })

  it('each model plan: the rule board from the latest check run, the newest run of each cfg, the Results table and the rule comments', () => {
    const { rules } = tab.plans[0].model
    expect(rules.map((r) => [r.name, r.kind, r.result.code])).toEqual([
      ['INV_XRemovesOnlyFromGrid', 'feature', 'breaks'], ['INV_RemoveFromReportGone', 'feature', 'holds'], ['INV_UndoRestores', 'feature', 'holds'],
      ['INV_NoXWithoutPrivilege', 'feature', 'holds'], ['INV_GridMatchesReport', 'feature', 'holds'],
      ['REACH_ReportModeX', 'reach', 'breaks'], ['REACH_SettingChangedMidEdit', 'reach', 'breaks'],
    ])
    expect(rules[0]).toMatchObject({ plain: 'with the setting on remove-from-grid, "x" leaves Report Objects as they were.', wentTo: 'Q4', result: { steps: 7 } })
    expect(rules[1].result).toEqual({ code: 'holds', states: 214772, cfg: 'BCIN6386Formal.cfg' })
    expect(rules.find((r) => r.name === 'REACH_SettingChangedMidEdit').wentTo).toBe('Align 6')
  })

  it('each model plan: one story per broken feature rule and reach target, and the walks summary', () => {
    const { stories, walks } = tab.plans[0].model
    expect(stories.map((s) => [s.name, s.steps, s.path.length])).toEqual([['INV_XRemovesOnlyFromGrid', 7, 7], ['REACH_ReportModeX', 5, 5], ['REACH_SettingChangedMidEdit', 9, 9]])
    expect(walks).toMatchObject({ walks: 2, steps: 6, targetArrows: 2, coveredArrows: 2 })
  })

  it('PBT runs oldest first, the D6 history marked as surface runs', () => {
    expect(tab.runs.map((r) => [r.run, r.featureKey, r.surfaceRun])).toEqual([
      ['20261124T010941Z-RPT_BOMBADIL_M1_20261124', null, true], ['20261124T011813Z-RPT_BOMBADIL_M2_20261124', null, true],
      ['20261124T012755Z-RPT_BOMBADIL_M3_20261124', null, true], ['20261124T014958Z-RPT_BOMBADIL_M1_20261124', null, true],
      ['20261124T130000Z-bcin6386-copy', 'BCIN-6386', false],
    ])
    expect(tab.runs[1]).toMatchObject({ clicks: 3207, inputs: 15, verdict: 'lead', replay: { attempts: 3, reproduced: 0, passed: false } })
  })

  it('plan runs: steps in trace order with the model steps flagged, totals, and the owner gate beside the reported minutes', () => {
    const [run] = tab.planRuns
    expect(run).toMatchObject({ folder: 'BCIN-6386-formal', stepsFrom: 'trace', sessions: 1, ownerMinutes: 25, gateWaitMs: 70 * MIN, totals: { usd: 10, aiMs: 108 * MIN, tokens: 10_000 } })
    expect(run.steps.map((s) => [s.name, s.model, s.usd])).toEqual([
      ['sources', false, 1.25], ['draft', false, 2.5], ['model-author', true, 4.75], ['model-run', true, 0.5], ['coverage', true, 0.75], ['freeze', false, 0.25], ['owner-review', false, 0],
    ])
    expect(run.model).toEqual({ usd: 6, aiMs: 59 * MIN, tokens: 6000 })
  })

  it('side by side of the same key with and without a model; a single-run session pays the old plan', () => {
    expect(tab.sideBySide).toEqual([{
      key: 'BCIN-6386',
      plans: [
        { folder: 'BCIN-6386', hasModel: false, cases: 30, questions: 3, alignmentRows: 3, usd: 6.4, aiMs: 52 * MIN, costFrom: 'session', ownerMinutes: null, gateWallMs: null },
        { folder: 'BCIN-6386-formal', hasModel: true, cases: 34, questions: 5, alignmentRows: 6, usd: 10, aiMs: 108 * MIN, costFrom: 'run-cost', ownerMinutes: 25, gateWallMs: 70 * MIN },
      ],
    }])
  })

  it('a plan run with no stage trace and no run total: model measures unknown, the single-run session pays the side by side', () => {
    const rows = [
      ...tab.rawRows,
      runCost('old', 'BCIN-6386', 'none', [], { usd: null, aiMs: null, tokens: null }),
    ]
    const next = formalTab(rows, { filter: {} })
    expect(next.planRuns.find((r) => r.folder === 'BCIN-6386')).toMatchObject({ stepsFrom: 'none', model: { usd: null, aiMs: null, tokens: null }, totals: { usd: null } })
    expect(next.sideBySide[0].plans[0]).toMatchObject({ folder: 'BCIN-6386', usd: 6.4, costFrom: 'session' })
  })

  it('base surfaces with their open backlog rows (current state, not narrowed by the span)', () => {
    const [s] = tab.surfaces
    expect(s).toMatchObject({ id: 'report-editor', contract: 'R1', status: 'active', buildRecorded: false, backlog: { open: 16 - 1, closed: 1 } })
    expect(s.openItems.map((i) => i.id)).toContain('BG-16')
    expect(s.openItems).toHaveLength(15)
  })

  it('unknown stays null: a plan with no coverage record or runs has null funnel steps and machine time', () => {
    const empty = formalTab([{ id: 'formal:plan:X-1', lane: 'formal', date: '2026-11-24', project: 'X', view: null, job: null, model: null, source: { kind: 'formal-plan-folder' }, facts: { kind: 'plan', folder: 'X-1', key: 'X-1', hasModel: true } }], { filter: {} })
    expect(empty.plans[0].funnel).toEqual({ states: null, statesGenerated: null, arrows: null, covered: null, notTested: null, unmapped: null, results: 0, went: { question: 0, alignment: 0, case: 0, backlog: 0, none: 0 } })
    expect(empty.plans[0].tlc).toEqual({ runs: 0, machineMs: null, coverageMs: null, ableToFail: { hit: false, code: 'no-able-to-fail-run', rules: [] } })
    expect(empty).toMatchObject({ runs: [], planRuns: [], sideBySide: [], surfaces: [] })
  })
})
