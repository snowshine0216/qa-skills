// readFormal: what each model plan adds for the integration visuals (SPEC formal-integration S3): the coverage.md
// arrows, formal/compare.json, formal/walks.json, the rule comments of the feature and base modules, and the break
// paths of each TLC run's out/report.md. Real temp dirs; a bad input is quarantined, never a crash.
import { rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readFormal } from '../../../lib/readers/formal/index.mjs'
import { READ_AT, formalPlan, formalRoot, outputOf, registryDirOf } from './fixtureRoot.mjs'

const PLAN = 'qa-test-plan/BCIN-6386-formal'

describe('readFormal: the model plan extras', () => {
  let root
  const read = () => readFormal({ outputRoot: outputOf(root), registryDir: registryDirOf(root), readAt: READ_AT })
  const rowsOf = (out, kind) => out.rows.filter((r) => r.facts.kind === kind)

  beforeEach(() => { root = formalRoot() })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('one arrow row per coverage.md arrow, numbered in table order, with its cases or its reason', () => {
    const arrows = rowsOf(read(), 'arrow')
    arrows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(arrows.map((r) => [r.id, r.source.kind, r.source.ref])).toEqual([1, 2, 3].map((n) => [`formal:arrow:BCIN-6386-formal:${n}`, 'formal-plan-arrow', `${PLAN}/model/coverage.md`]))
    expect(arrows[2].facts).toEqual({
      kind: 'arrow', folder: 'BCIN-6386-formal', n: 3, from: 'Editor live, setting remove-from-report', step: 'you choose Undo', to: 'Object back in the report',
      cases: [], notTested: 'Undo is not armed by "x" (base P10)',
    })
  })

  it('compare.json and walks.json: one row each, owned by the plans receipt', () => {
    const out = read()
    const [compare] = rowsOf(out, 'compare')
    const [walks] = rowsOf(out, 'walks')
    expect([compare.id, compare.source.kind, compare.source.ref]).toEqual(['formal:compare:BCIN-6386-formal', 'formal-plan-compare', `${PLAN}/formal/compare.json`])
    expect(compare.facts).toMatchObject({ folder: 'BCIN-6386-formal', against: 'BCIN-6386', arrows: [{ n: 1, frozen: true }, { n: 3, frozen: false }] })
    expect([walks.id, walks.source.kind]).toEqual(['formal:walks:BCIN-6386-formal', 'formal-plan-walks'])
    expect(walks.facts).toMatchObject({ folder: 'BCIN-6386-formal', target: 'cases', targetArrows: 2, coveredArrows: 2 })
    expect(walks.facts.walks.map((w) => w.id)).toEqual(['W1', 'W2'])
    expect(out.receipts.find((r) => r.sourceId === 'formal-plans').status).toBe('ok')
  })

  it('the model row: its module and the plain words of each cfg rule commented in the feature .tla', () => {
    const [model] = rowsOf(read(), 'model')
    expect(validateRow(model)).toEqual({ ok: true, errors: [] })
    expect([model.id, model.source.kind, model.source.ref]).toEqual(['formal:model:BCIN-6386-formal', 'formal-plan-model', `${PLAN}/model/BCIN6386Formal.tla`])
    expect(model.facts).toEqual({
      kind: 'model', folder: 'BCIN-6386-formal', module: 'BCIN6386Formal',
      ruleNotes: {
        INV_XRemovesOnlyFromGrid: 'with the setting on remove-from-grid, "x" leaves Report Objects as they were.',
        INV_RemoveFromReportGone: 'an object removed from the report is gone from Report Objects.',
        INV_UndoRestores: 'Undo after a grid removal brings the object back.',
        INV_GridMatchesReport: 'every grid object is a report object.',
        REACH_ReportModeX: 'Q2: report mode with "x" offered on a grid object.',
        REACH_SettingChangedMidEdit: 'the setting changes in another tab while you edit.',
      },
    })
  })

  it('the base rules\' plain words come from the base module beside the registry', () => {
    const [surface] = rowsOf(read(), 'surface')
    expect(surface.facts.ruleNotes).toEqual({
      INV_LIVE: 'in a live editor the grid shows the current definition.',
      INV_NOLOSS: 'leaving the editor never drops your edits without asking.',
      INV_ASK: '"Do you want to save your report?" appears only when something would be lost.',
      INV_CONSUME: 'consumption shows the saved template and filters.',
    })
  })

  it('a TLC run with an out/report.md carries its break paths; one without reads null', () => {
    const runs = rowsOf(read(), 'tlc-run')
    const latest = runs.find((r) => r.id === 'formal:tlc-run:BCIN6386Formal/20261124T105300Z-BCIN6386Formal')
    expect(latest.facts.paths.map((p) => [p.name, p.steps, p.path.length])).toEqual([['REACH_ReportModeX', 5, 5], ['INV_XRemovesOnlyFromGrid', 7, 7], ['REACH_SettingChangedMidEdit', 9, 9]])
    expect(latest.facts.paths[1].path[6]).toEqual({ step: 'you click "x" on a grid object', state: 'Object gone from the report' })
    expect(runs.find((r) => r.id === 'formal:tlc-run:BCIN6386Formal/20261124T103100Z-BCIN6386Formal').facts.paths).toBe(null)
  })

  it('no compare.json, walks.json or feature .tla: no rows for them, nothing quarantined, notes null', () => {
    ;['formal/compare.json', 'formal/walks.json', 'model/BCIN6386Formal.tla'].forEach((f) => rmSync(join(formalPlan(root), f)))
    const out = read()
    expect(rowsOf(out, 'compare')).toEqual([])
    expect(rowsOf(out, 'walks')).toEqual([])
    expect(rowsOf(out, 'model')[0].facts).toMatchObject({ module: 'BCIN6386Formal', ruleNotes: null })
    expect(out.quarantine).toEqual([])
  })

  it('a bad compare.json or walks.json is quarantined with a reason; the rest is still read', () => {
    writeFileSync(join(formalPlan(root), 'formal', 'compare.json'), JSON.stringify({ schema: 'formal-compare/v1', against: 'BCIN-6386', arrows: 'all' }))
    writeFileSync(join(formalPlan(root), 'formal', 'walks.json'), '{ truncated')
    const out = read()
    expect(out.quarantine.map((q) => [q.ref, q.reason, q.detail])).toEqual([
      [`${PLAN}/formal/compare.json`, 'FORMAL_RECORD_INVALID', 'arrows: not [{ from, step, to, cases, frozen }]'],
      [`${PLAN}/formal/walks.json`, 'JSON_UNPARSEABLE', expect.any(String)],
    ])
    expect(rowsOf(out, 'arrow')).toHaveLength(3)
  })

  it('a coverage.md arrow row the gate rejects is set aside with ARROW_ROW_INVALID; no arrow table is ARROW_TABLE_MISSING', () => {
    const md = join(formalPlan(root), 'model', 'coverage.md')
    writeFileSync(md, '| From | Step | To | Covered by |\n|---|---|---|---|\n| A | s | B | TC-01 |\n| A | t | C | maybe |\n\n| Result | Kind | Went to |\n|---|---|---|\n| x | reach | TC-01 |\n')
    const out = read()
    expect(out.quarantine.map((q) => [q.reason, q.detail])).toEqual([['ARROW_ROW_INVALID', 'coverage.md line 4: "maybe" is neither TC-n nor "Not tested: <reason>"']])
    expect(rowsOf(out, 'arrow').map((r) => r.facts.n)).toEqual([1])
    writeFileSync(md, '| Result | Kind | Went to |\n|---|---|---|\n| x | reach | TC-01 |\n')
    expect(read().quarantine.map((q) => [q.ref, q.reason])).toEqual([[`${PLAN}/model/coverage.md`, 'ARROW_TABLE_MISSING']])
  })
})
