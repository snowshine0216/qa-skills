// Formal verification metrics (SPEC-scorecard-formal-tab §2) over plain rows. No targets (ADR 0041):
// each one is a count or a rate whose units open like every other rate.
import { describe, expect, it } from 'vitest'
import { computeOne } from '../../lib/metrics/compute.mjs'
import { catalogEntry } from '../../lib/metrics/catalog.mjs'

const source = (kind) => ({ kind, ref: 'r', hash: null, readAt: '2026-11-25T00:00:00Z' })
const formal = (kind, key, facts, date = '2026-11-24') => ({
  id: `formal:${kind}:${key}`, lane: 'formal', date, project: 'BCIN', view: null, job: null, model: null,
  source: source(`formal-${kind}`), facts: { kind, ...facts }, corrections: [], verdictOverride: null,
})
const receipts = ['formal-tlc', 'formal-plans', 'formal-pbt', 'formal-base', 'usage']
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
    expect(catalogEntry('formal.cost.model-share')).toMatchObject({ kind: 'rate', requiredSources: ['usage'] })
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

  it('able-to-fail: a plan counts when its able-to-fail run broke a rule its latest check run holds', () => {
    const rows = [
      plan('A', true), plan('B', true), plan('C', true), plan('D', false),
      tlc('A/1', 'A', 'check', ['INV_X']), tlc('A/2', 'A', 'able-to-fail', ['INV_X', 'INV_Gone']),
      tlc('B/1', 'B', 'check', ['INV_X']), tlc('B/2', 'B', 'able-to-fail', ['INV_X']),
    ]
    const r = run({ includeUnits: true })('formal.tla.able-to-fail', rows)
    expect(r).toMatchObject({ state: 'ok', k: 1, n: 3 })
    expect(r.units.map((u) => [u.row.facts.folder, u.hit, u.reason.code])).toEqual([
      ['A', true, 'broke-feature-rule'], ['B', false, 'broke-only-check-rules'], ['C', false, 'no-able-to-fail-run'],
    ])
  })

  it('able-to-fail falls back to the plan runs.jsonl pointers when no run.json of the plan was read', () => {
    const indexed = (runs) => formal('plan', 'E', { folder: 'E', key: 'E-1', hasModel: true, indexedRuns: runs })
    const runs = [{ purpose: 'check', endedAt: '2026-11-24T08:08:11.030Z', exit: 1, rulesBroken: ['INV_NOLOSS', 'INV_ASK'] },
      { purpose: 'able-to-fail', endedAt: '2026-11-24T08:08:16.962Z', exit: 1, rulesBroken: ['INV_DE_MODAL_IN_AUTHORING', 'INV_NOLOSS', 'INV_ASK'] }]
    const r = run({ includeUnits: true })('formal.tla.able-to-fail', [indexed(runs)])
    expect(r).toMatchObject({ k: 1, n: 1 })
    expect(r.units[0].reason.text).toBe('the able-to-fail run broke INV_DE_MODAL_IN_AUTHORING')
  })

  it('able-to-fail with no check run: any broken rule counts', () => {
    expect(compute('formal.tla.able-to-fail', [plan('A', true), tlc('A/2', 'A', 'able-to-fail', ['INV_Gone'])])).toMatchObject({ k: 1, n: 1 })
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
  const runCost = (id, stepsFrom, steps, usd) => ({
    id: `run-cost:claude:${id}:qa-test-plan/BCIN-6386-formal`, lane: 'run-cost', date: '2026-11-24', project: null, view: null, job: null, model: null,
    source: source('usage-claude'), corrections: [],
    facts: { skill: 'qa-test-plan', runDir: 'qa-test-plan/BCIN-6386-formal', sessionId: id, stepsFrom, steps: steps.map(([name, u]) => ({ name, usd: u })), totals: { usd } },
  })

  it('USD in model-author, model-run and coverage ÷ USD of the plan run, traced plans only', () => {
    const rows = [
      runCost('s1', 'trace', [['sources', 1], ['model-author', 2], ['model-run', 1], ['model-author', 1], ['coverage', 1], ['owner-review', 0]], 8),
      runCost('s2', 'none', [], 5),
    ]
    const r = compute('formal.cost.model-share', rows)
    expect(r).toMatchObject({ state: 'ok', value: 5 / 8, share: { part: 5, whole: 8, unit: 'usd' }, ci: null })
  })

  it('a run whose model step USD is unknown is pending, never counted as 0', () => {
    const rows = [runCost('s1', 'trace', [['model-author', null], ['draft', 1]], 3), runCost('s2', 'trace', [['model-run', 1], ['draft', 1]], 2)]
    expect(compute('formal.cost.model-share', rows)).toMatchObject({ value: 0.5, share: { part: 1, whole: 2 }, pending: 1 })
    expect(compute('formal.cost.model-share', [rows[0]])).toMatchObject({ state: 'unavailable', value: null })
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
