// readFormal over a pilot-shaped data root (real temp dirs): the formal lane's rows, one receipt per
// input, and quarantine (never a crash) for a bad file. SPEC-scorecard-formal-tab §1.
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { validateRow } from '../../../lib/ledger/schema.mjs'
import { readFormal } from '../../../lib/readers/formal/index.mjs'
import { READ_AT, formalPlan, formalRoot, outputOf, registryDirOf, writeText } from './fixtureRoot.mjs'

const kindsOf = (rows) => rows.reduce((acc, r) => ({ ...acc, [r.facts.kind]: (acc[r.facts.kind] ?? 0) + 1 }), {})

describe('readFormal on the pilot fixtures', () => {
  let root
  const read = () => readFormal({ outputRoot: outputOf(root), registryDir: registryDirOf(root), readAt: READ_AT })

  beforeEach(() => { root = formalRoot() })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('reads every input into valid formal rows with four ok receipts', () => {
    const out = read()
    expect(kindsOf(out.rows)).toEqual({ 'tlc-run': 4, coverage: 1, result: 6, 'pbt-run': 5, surface: 1, 'backlog-item': 16, plan: 2, arrow: 3, compare: 1, walks: 1, model: 1 })
    out.rows.forEach((row) => expect(validateRow(row)).toEqual({ ok: true, errors: [] }))
    expect(out.rows.every((r) => r.lane === 'formal' && r.id.startsWith('formal:'))).toBe(true)
    expect(out.receipts.map((r) => [r.sourceId, r.status, r.itemsRead])).toEqual([
      ['formal-tlc', 'ok', 4], ['formal-plans', 'ok', 2], ['formal-pbt', 'ok', 5], ['formal-base', 'ok', 1],
    ])
    expect(out.quarantine).toEqual([])
  })

  it('row ids, refs and source kinds name the record; no absolute path leaks', () => {
    const out = read()
    const run = out.rows.find((r) => r.id === 'formal:tlc-run:BCIN6386Formal/20261124T104000Z-BCIN6386FormalAtf')
    expect(run).toMatchObject({ date: '2026-11-24', project: 'BCIN', source: { kind: 'formal-tlc-run', ref: 'qa-test-plan/models/BCIN6386Formal/20261124T104000Z-BCIN6386FormalAtf/run.json' } })
    expect(run.source.hash).toMatch(/^sha256:/)
    expect(out.rows.find((r) => r.id === 'formal:coverage:BCIN-6386-formal').source.kind).toBe('formal-plan-coverage')
    expect(out.rows.find((r) => r.id === 'formal:result:BCIN-6386-formal:1').facts).toMatchObject({ folder: 'BCIN-6386-formal', kind: 'result', resultKind: 'rule-break', placements: ['question'], placed: true })
    expect(out.rows.find((r) => r.id === 'formal:pbt-run:20261124T011813Z-RPT_BOMBADIL_M2_20261124').source.kind).toBe('formal-pbt-run')
    expect(out.rows.find((r) => r.id === 'formal:surface:report-editor').source).toMatchObject({ kind: 'formal-base-surface', ref: 'references/models/registry.json' })
    expect(out.rows.find((r) => r.id === 'formal:backlog-item:report-editor:BG-13').source).toMatchObject({ kind: 'formal-base-backlog', ref: 'references/models/report-editor/backlog.md' })
    expect(JSON.stringify(out)).not.toContain(root)
  })

  it('a plan row for the model plan and its same-key partner without a model', () => {
    const plans = read().rows.filter((r) => r.facts.kind === 'plan').map((r) => [r.id, r.facts])
    expect(plans).toEqual([
      ['formal:plan:BCIN-6386', { kind: 'plan', folder: 'BCIN-6386', key: 'BCIN-6386', hasModel: false, cases: 30, questions: 3, alignmentRows: 3, gateWallMs: null, ownerMinutes: null, gates: 0, runsIndexed: 0, indexedRuns: [] }],
      ['formal:plan:BCIN-6386-formal', { kind: 'plan', folder: 'BCIN-6386-formal', key: 'BCIN-6386', hasModel: true, cases: 34, questions: 5, alignmentRows: 6, gateWallMs: 70 * 60_000, ownerMinutes: 25, gates: 1, runsIndexed: 3,
        indexedRuns: [
          { run: 'output/qa-test-plan/models/BCIN6386Formal/20261124T103100Z-BCIN6386Formal/run.json', module: 'BCIN6386Formal', purpose: 'check', endedAt: '2026-11-24T10:32:21.000Z', exit: 12, rulesBroken: ['INV_XRemovesOnlyFromGrid'], featureRulesBroken: ['INV_XRemovesOnlyFromGrid'] },
          { run: 'output/qa-test-plan/models/BCIN6386Formal/20261124T104000Z-BCIN6386FormalAtf/run.json', module: 'BCIN6386Formal', purpose: 'able-to-fail', endedAt: '2026-11-24T10:40:52.000Z', exit: 12, rulesBroken: ['INV_RemoveFromReportGone', 'INV_XRemovesOnlyFromGrid'], featureRulesBroken: ['INV_RemoveFromReportGone', 'INV_XRemovesOnlyFromGrid'] },
          { run: 'output/qa-test-plan/models/BCIN6386Formal/20261124T105300Z-BCIN6386Formal/run.json', module: 'BCIN6386Formal', purpose: 'check', endedAt: '2026-11-24T10:54:47.000Z', exit: 12, rulesBroken: ['INV_XRemovesOnlyFromGrid'], featureRulesBroken: ['INV_XRemovesOnlyFromGrid'] },
        ] }],
    ])
  })

  it('a TLC run row names its run.json relative to the main checkout (to merge with runs.jsonl); the surface carries its base rules', () => {
    const out = read()
    const run = out.rows.find((r) => r.id === 'formal:tlc-run:BCIN6386Formal/20261124T104000Z-BCIN6386FormalAtf')
    expect(run.facts.run).toBe('output/qa-test-plan/models/BCIN6386Formal/20261124T104000Z-BCIN6386FormalAtf/run.json')
    expect(out.rows.find((r) => r.facts.kind === 'surface').facts.baseRules).toEqual(['TypeOK', 'INV_LIVE', 'INV_NOLOSS', 'INV_ASK', 'INV_CONSUME'])
  })

  it('a bad run.json, summary.json or coverage.json is quarantined with a reason; the rest is still read', () => {
    writeText(join(outputOf(root), 'qa-test-plan', 'models', 'X', '20261124T000000Z-X', 'run.json'), '{ truncated')
    writeText(join(outputOf(root), 'qa-formal', 'pbt', '20261124T000000Z-bad', 'summary.json'), JSON.stringify({ schema: 'formal-pbt-run/v1', surface: 'x', target: 'y', featureKey: null, actions: { clicks: -1, inputs: 0 }, violations: [], replay: null }))
    writeFileSync(join(formalPlan(root), 'formal', 'coverage.json'), JSON.stringify({ schema: 'formal-coverage/v0' }))
    const out = read()
    expect(out.quarantine.map((q) => [q.ref, q.reason])).toEqual([
      ['qa-test-plan/models/X/20261124T000000Z-X/run.json', 'JSON_UNPARSEABLE'],
      ['qa-test-plan/BCIN-6386-formal/formal/coverage.json', 'FORMAL_RECORD_INVALID'],
      ['qa-formal/pbt/20261124T000000Z-bad/summary.json', 'FORMAL_RECORD_INVALID'],
    ])
    expect(out.receipts.map((r) => [r.sourceId, r.status])).toEqual([['formal-tlc', 'partial'], ['formal-plans', 'partial'], ['formal-pbt', 'partial'], ['formal-base', 'ok']])
    expect(kindsOf(out.rows)).toMatchObject({ 'tlc-run': 4, 'pbt-run': 5, result: 6 })
    expect(kindsOf(out.rows).coverage).toBeUndefined()
  })

  it('a runs.jsonl line that is not a formal-tlc-run-pointer/v1 is quarantined by line; the good lines still count', () => {
    const index = join(formalPlan(root), 'formal', 'runs.jsonl')
    writeFileSync(index, `${readFileSync(index, 'utf8')}{"schema":"formal-tlc-run-pointer/v0","purpose":"check"}\nnot json\n`)
    const out = read()
    expect(out.quarantine.map((q) => [q.ref, q.reason])).toEqual([
      ['qa-test-plan/BCIN-6386-formal/formal/runs.jsonl#L4', 'FORMAL_RECORD_INVALID'],
      ['qa-test-plan/BCIN-6386-formal/formal/runs.jsonl#L5', 'JSON_UNPARSEABLE'],
    ])
    expect(out.rows.find((r) => r.id === 'formal:plan:BCIN-6386-formal').facts.runsIndexed).toBe(3)
  })

  it('a model plan whose coverage.md has no Results table is quarantined RESULTS_TABLE_MISSING; a bad results row alone is set aside', () => {
    const md = join(formalPlan(root), 'model', 'coverage.md')
    writeFileSync(md, '| From | Step | To | Covered by |\n|---|---|---|---|\n')
    expect(read().quarantine.map((q) => [q.ref, q.reason])).toEqual([['qa-test-plan/BCIN-6386-formal/model/coverage.md', 'RESULTS_TABLE_MISSING']])
    writeFileSync(md, '| Result | Kind | Went to |\n|---|---|---|\n| a | reach | TC-01 |\n| b | reach | elsewhere |\n')
    const out = read()
    expect(out.quarantine).toEqual([
      { ref: 'qa-test-plan/BCIN-6386-formal/model/coverage.md', reason: 'RESULTS_ROW_INVALID', detail: 'coverage.md Results line 4: "elsewhere" is not Qn, Align n, TC-n, BG-n or "none: <reason>"' },
      { ref: 'qa-test-plan/BCIN-6386-formal/model/coverage.md', reason: 'ARROW_TABLE_MISSING', detail: null },
    ])
    expect(kindsOf(out.rows).result).toBe(1)
  })

  it.each(['formal', 'model'])('a %s/ folder that is a symlink out of the output root is not read; it is quarantined', (name) => {
    const outside = mkdtempSync(join(tmpdir(), 'hs-formal-outside-'))
    try {
      cpSync(join(formalPlan(root), name), outside, { recursive: true })
      rmSync(join(formalPlan(root), name), { recursive: true })
      symlinkSync(outside, join(formalPlan(root), name))
      const out = read()
      expect(out.quarantine).toContainEqual({ ref: `qa-test-plan/BCIN-6386-formal/${name}`, reason: 'FORMAL_DIR_OUTSIDE_OUTPUT', detail: null })
      const kinds = kindsOf(out.rows)
      if (name === 'formal') {
        expect(kinds.coverage).toBeUndefined()
        expect(out.rows.find((r) => r.id === 'formal:plan:BCIN-6386-formal').facts.runsIndexed).toBe(0)
      } else {
        expect(kinds.result).toBeUndefined()
      }
      expect(JSON.stringify(out)).not.toContain(outside)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('a formal/ symlink that stays inside the output root is read', () => {
    const shared = join(outputOf(root), 'shared-formal')
    cpSync(join(formalPlan(root), 'formal'), shared, { recursive: true })
    rmSync(join(formalPlan(root), 'formal'), { recursive: true })
    symlinkSync(shared, join(formalPlan(root), 'formal'))
    const out = read()
    expect(out.quarantine).toEqual([])
    expect(kindsOf(out.rows).coverage).toBe(1)
  })

  it('a broken registry or backlog is quarantined; a missing input is unavailable, not an error', () => {
    writeFileSync(join(registryDirOf(root), 'report-editor', 'backlog.md'), 'no table')
    const out = read()
    expect(out.quarantine.map((q) => [q.ref, q.reason])).toEqual([['references/models/report-editor/backlog.md', 'BACKLOG_INVALID']])
    expect(out.rows.find((r) => r.facts.kind === 'surface').facts.backlog).toBe(null)
    rmSync(join(outputOf(root), 'qa-formal'), { recursive: true })
    rmSync(registryDirOf(root), { recursive: true })
    const gone = read()
    expect(gone.receipts.map((r) => [r.sourceId, r.status])).toEqual([['formal-tlc', 'ok'], ['formal-plans', 'ok'], ['formal-pbt', 'unavailable'], ['formal-base', 'unavailable']])
  })

  it('an empty data root reads nothing and every receipt is unavailable', () => {
    rmSync(outputOf(root), { recursive: true })
    rmSync(registryDirOf(root), { recursive: true })
    const out = read()
    expect(out.rows).toEqual([])
    expect(out.receipts.map((r) => r.status)).toEqual(['unavailable', 'unavailable', 'unavailable', 'unavailable'])
  })
})
