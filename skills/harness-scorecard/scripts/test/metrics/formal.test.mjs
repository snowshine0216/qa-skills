// Formal verification metrics (SPEC-scorecard-formal-tab §2) over plain rows. No targets (ADR 0041):
// each one is a count or a rate whose units open like every other rate.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'
import { recStep, recordRow } from '../ui/recordRows.mjs'

const source = (kind) => ({ kind, ref: 'r', hash: null, readAt: '2026-11-25T00:00:00Z' })
const formal = (kind, key, facts, date = '2026-11-24') => ({
  id: `formal:${kind}:${key}`, lane: 'formal', date, project: 'BCIN', view: null, job: null, model: null,
  source: source(`formal-${kind}`), facts: { kind, ...facts }, corrections: [], verdictOverride: null,
})
const receipts = ['formal-tlc', 'formal-plans', 'formal-pbt', 'formal-base', 'taskmetrics']
  .map((sourceId) => ({ sourceId, status: 'ok', itemsRead: 1, itemsExpected: null, quarantined: [] }))
const run = (opts = {}) => (id, rows) => computeOne(id, rows, { receipts, asOf: '2026-11-30', ...opts })
const compute = run()

const plan = (folder, hasModel) => formal('plan', folder, { folder, key: 'BCIN-6386', hasModel })
const tlc = (key, folder, purpose, broken, startedAt = '2026-11-24T10:00:00.000Z') =>
  formal('tlc-run', key, { folder, purpose, startedAt, rulesBroken: broken.map((name) => ({ name, steps: 3 })), wallMs: 1000 })
const result = (folder, n, placed) => formal('result', `${folder}:${n}`, { folder, n, placed, placements: [placed ? 'case' : 'none'] })
const pbt = (key, violations, replay) => formal('pbt-run', key, { run: key, violations, replay })
const lead = { property: 'noErrorDialog', userVisible: true, onsets: 6, at: null, triage: 'lead' }
const item = (id, status, surface = 'report-editor') => formal('backlog-item', `${surface}:${id}`, { surface, id, status, itemKind: 'open-question' })

describe('catalog entries', () => {
  it('each formal id names its kind and its formal receipt; none carries a target', () => {
    expect(catalogEntry('formal.tla.plans')).toMatchObject({ kind: 'count', requiredSources: ['formal-plans'] })
    expect(catalogEntry('formal.tla.able-to-fail')).toMatchObject({ kind: 'rate', requiredSources: ['formal-plans', 'formal-tlc'] })
    expect(catalogEntry('formal.pbt.replayed')).toMatchObject({ kind: 'rate', requiredSources: ['formal-pbt'] })
    expect(catalogEntry('formal.cost.model-share')).toMatchObject({ kind: 'rate', requiredSources: ['taskmetrics'] })
    expect(catalogEntry('formal.base.backlog-open')).toMatchObject({ kind: 'count', requiredSources: ['formal-base'] })
    expect(Object.keys(catalogEntry('formal.tla.arrow-coverage'))).not.toContain('target')
  })
})

describe('formal.tla.*', () => {
  it('plans: plan folders with a model', () => {
    expect(compute('formal.tla.plans', [plan('BCIN-6386', false), plan('BCIN-6386-formal', true)])).toMatchObject({ state: 'ok', count: 1 })
  })

  it('arrow-coverage: covered arrows ÷ arrows from each plan coverage record; unknown arrows stay out', () => {
    const rows = [formal('coverage', 'A', { folder: 'A', arrows: 46, covered: 38 }), formal('coverage', 'B', { folder: 'B', arrows: 4, covered: 2 }), formal('coverage', 'C', { folder: 'C', arrows: null, covered: null })]
    expect(compute('formal.tla.arrow-coverage', rows)).toMatchObject({ state: 'ok', k: 40, n: 50, value: 0.8 })
    expect(compute('formal.tla.arrow-coverage', [])).toMatchObject({ state: 'unavailable', reason: 'NOTHING_TO_MEASURE' })
  })

  it('results-placed: results that went to a Qn, an alignment row, a case or a BG row ÷ all results', () => {
    const r = compute('formal.tla.results-placed', [result('A', 1, true), result('A', 2, true), result('A', 3, false)])
    expect(r).toMatchObject({ state: 'ok', k: 2, n: 3 })
  })

  // One definition of "able to fail", shared with qa-test-plan's coverage gate (lib/formal/resultsTable.mjs): an
  // able-to-fail run broke a feature rule, i.e. its featureRulesBroken (written by write-tlc-run.mjs) is not empty.
  const BASE = ['TypeOK', 'INV_LIVE', 'INV_NOLOSS', 'INV_ASK', 'INV_CONSUME']
  const surface = (baseRules = BASE) => formal('surface', 'report-editor', { id: 'report-editor', baseRules })
  const tlcF = (key, folder, purpose, broken, feature, extra = {}) =>
    formal('tlc-run', key, { folder, purpose, surface: 'report-editor', startedAt: '2026-11-24T10:00:00.000Z', rulesBroken: broken.map((name) => ({ name, steps: 3 })), featureRulesBroken: feature ? feature.map((name) => ({ name, steps: 3 })) : null, wallMs: 1000, ...extra })
  const units = (rows) => run({ includeUnits: true })('formal.tla.able-to-fail', rows)
  const outcome = (r) => r.units.map((u) => [u.row.facts.folder, u.hit, u.reason.code])

  it('able-to-fail: a plan counts when an able-to-fail run broke a feature rule (featureRulesBroken)', () => {
    const rows = [
      plan('A', true), plan('B', true), plan('C', true), plan('D', false),
      tlcF('A/1', 'A', 'check', ['INV_X'], ['INV_X']), tlcF('A/2', 'A', 'able-to-fail', ['INV_X', 'INV_Gone'], ['INV_X', 'INV_Gone']),
      tlcF('B/1', 'B', 'check', ['INV_NOLOSS'], []), tlcF('B/2', 'B', 'able-to-fail', ['INV_NOLOSS'], []),
    ]
    const r = units(rows)
    expect(r).toMatchObject({ state: 'ok', k: 1, n: 3 })
    expect(outcome(r)).toEqual([['A', true, 'broke-feature-rule'], ['B', false, 'broke-only-base-rules'], ['C', false, 'no-able-to-fail-run']])
    expect(r.units[0].reason.text).toBe('the able-to-fail run broke INV_X, INV_Gone')
  })

  it('(A) the copy broke only base rules: not able to fail, recorded or from an older record', () => {
    const recorded = [plan('A', true), tlcF('A/1', 'A', 'check', ['INV_NOLOSS'], []), tlcF('A/2', 'A', 'able-to-fail', ['INV_NOLOSS', 'INV_ASK'], [])]
    const older = [plan('A', true), surface(), tlcF('A/1', 'A', 'check', ['INV_NOLOSS']), tlcF('A/2', 'A', 'able-to-fail', ['INV_NOLOSS', 'INV_ASK'])]
    expect(outcome(units(recorded))).toEqual([['A', false, 'broke-only-base-rules']])
    expect(outcome(units(older))).toEqual([['A', false, 'broke-only-base-rules']])
  })

  it('(B) the check run and the copy both break the feature rule INV_F2: able to fail', () => {
    const recorded = [plan('A', true), tlcF('A/1', 'A', 'check', ['INV_F2'], ['INV_F2']), tlcF('A/2', 'A', 'able-to-fail', ['INV_F2'], ['INV_F2'])]
    const older = [plan('A', true), surface(), tlcF('A/1', 'A', 'check', ['INV_F2']), tlcF('A/2', 'A', 'able-to-fail', ['INV_F2'])]
    expect(outcome(units(recorded))).toEqual([['A', true, 'broke-feature-rule']])
    expect(outcome(units(older))).toEqual([['A', true, 'broke-feature-rule']])
  })

  it('an older record with no base rules to read is pending, never a guess', () => {
    const r = units([plan('A', true), tlcF('A/2', 'A', 'able-to-fail', ['INV_Gone'])])
    expect(outcome(r)).toEqual([['A', null, 'base-rules-unknown']])
    expect(r).toMatchObject({ pending: 1 })
  })

  it('able-to-fail reads the plan runs.jsonl pointers when no run.json of the plan was read', () => {
    const indexed = (runs) => formal('plan', 'E', { folder: 'E', key: 'E-1', hasModel: true, indexedRuns: runs })
    const runs = [{ run: null, module: 'F', purpose: 'check', endedAt: '2026-11-24T08:08:11.030Z', exit: 1, rulesBroken: ['INV_NOLOSS', 'INV_ASK'], featureRulesBroken: null },
      { run: null, module: 'F', purpose: 'able-to-fail', endedAt: '2026-11-24T08:08:16.962Z', exit: 1, rulesBroken: ['INV_DE_MODAL_IN_AUTHORING', 'INV_NOLOSS', 'INV_ASK'], featureRulesBroken: null }]
    const r = units([indexed(runs), surface()])
    expect(r).toMatchObject({ k: 1, n: 1 })
    expect(r.units[0].reason.text).toBe('the able-to-fail run broke INV_DE_MODAL_IN_AUTHORING')
  })

  it('merges run.json rows with runs.jsonl pointers: an able-to-fail run in a custom out dir still counts', () => {
    const checkPath = 'output/qa-test-plan/models/F/20261124T100000Z-F/run.json'
    const indexed = formal('plan', 'A', { folder: 'A', key: 'A-1', hasModel: true, indexedRuns: [
      { run: checkPath, module: 'F', purpose: 'check', endedAt: '2026-11-24T10:01:00.000Z', exit: 1, rulesBroken: ['INV_F2'], featureRulesBroken: ['INV_F2'] },
      { run: null, module: 'F', purpose: 'able-to-fail', endedAt: '2026-11-24T10:05:00.000Z', exit: 1, rulesBroken: ['INV_F7'], featureRulesBroken: ['INV_F7'] },
    ] })
    const r = units([indexed, tlcF('F/1', 'A', 'check', ['INV_F2'], ['INV_F2'], { run: checkPath })])
    expect(outcome(r)).toEqual([['A', true, 'broke-feature-rule']])
    expect(r.units[0].reason.text).toBe('the able-to-fail run broke INV_F7')
  })

  it('run.json wins over its own runs.jsonl pointer', () => {
    const path = 'output/qa-test-plan/models/F/20261124T100500Z-F/run.json'
    const indexed = formal('plan', 'A', { folder: 'A', key: 'A-1', hasModel: true, indexedRuns: [
      { run: path, module: 'F', purpose: 'able-to-fail', endedAt: '2026-11-24T10:05:00.000Z', exit: 1, rulesBroken: ['INV_F7'], featureRulesBroken: ['INV_F7'] },
    ] })
    const r = units([indexed, tlcF('F/2', 'A', 'able-to-fail', ['INV_NOLOSS'], [], { run: path })])
    expect(outcome(r)).toEqual([['A', false, 'broke-only-base-rules']])
  })
})

describe('formal.pbt.*', () => {
  const rows = [
    pbt('m1', [{ ...lead, userVisible: false, triage: 'tool' }], null),
    pbt('m2', [lead], { attempts: 3, reproduced: 0 }),
    pbt('m3', [lead], null),
    pbt('p', [lead], { attempts: 3, reproduced: 2 }),
  ]

  it('runs: every PBT run', () => {
    expect(compute('formal.pbt.runs', rows)).toMatchObject({ state: 'ok', count: 4 })
  })

  it('replayed: user-visible leads that passed the 2-of-3 replay gate ÷ leads replayed; a lead not replayed is pending', () => {
    expect(compute('formal.pbt.replayed', rows)).toMatchObject({ state: 'ok', k: 1, n: 2, pending: 1 })
  })
})

describe('formal.cost.model-share', () => {
  // A qa-test-plan plan_round record (SPEC-records-only T38); steps null = a record with no steps.
  const round = (n, steps, costUsd) => recordRow({
    skill: 'qa-test-plan', taskType: 'plan_round', runDir: 'qa-test-plan/BCIN-6386-formal', taskId: `plan_round:BCIN-6386-formal:r${n}`,
    steps: steps && steps.map(([name, u]) => recStep(name, u)), ...(costUsd !== undefined ? { costUsd } : {}),
  })

  it('USD in model-author, model-run and coverage ÷ USD of the plan run, traced plans only', () => {
    const rows = [
      round(1, [['sources', 1], ['model-author', 2], ['model-run', 1], ['model-author', 1], ['coverage', 1], ['owner-review', 0], ['(between steps)', 2]]),
      round(2, [['(not recorded)', 5]]),
      round(3, null, 4),
    ]
    const r = compute('formal.cost.model-share', rows)
    expect(r).toMatchObject({ state: 'ok', value: 5 / 8, share: { part: 5, whole: 8, unit: 'usd' }, ci: null })
  })

  it('a run whose model step USD is unknown is pending, never counted as 0', () => {
    const rows = [round(1, [['model-author', null], ['draft', 1]], 3), round(2, [['model-run', 1], ['draft', 1]])]
    expect(compute('formal.cost.model-share', rows)).toMatchObject({ value: 0.5, share: { part: 1, whole: 2 }, pending: 1 })
    expect(compute('formal.cost.model-share', [rows[0]])).toMatchObject({ state: 'unavailable', value: null })
  })

  it('reads records only: a taskmetrics source not collected is an error, never 0', () => {
    expect(run({ receipts: [] })('formal.cost.model-share', [])).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:taskmetrics' })
  })
})

describe('formal.base.backlog-open', () => {
  it('open backlog rows, per surface', () => {
    const r = compute('formal.base.backlog-open', [item('BG-1', 'open'), item('BG-2', 'closed'), item('BG-1', 'open', 'dashboard')])
    expect(r).toMatchObject({ state: 'ok', count: 2, bySurface: { 'report-editor': 1, dashboard: 1 } })
  })

  it('not collected: an error, never 0', () => {
    expect(run({ receipts: [] })('formal.base.backlog-open', [])).toMatchObject({ state: 'error', reason: 'SOURCE_NOT_COLLECTED:formal-base' })
  })
})
