// @vitest-environment jsdom
// Defect verify → Cost by step and the per-run cost panel (SPEC-verify-areview-cost §4.1; SPEC-records-only T38).
// The table and the panel render for real into jsdom; the controller opens a run's panel in the
// evidence dialog from the template beside its row. No mocks: the data is already on the page.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { costSteps as costStepsOf } from '../../lib/ui/costSteps.mjs'
import { costStepsSection } from '../../../ui/js/render/fnCostSteps.js'
import { runCostPanel } from '../../../ui/js/render/runCostPanel.js'
import { bindRunCost } from '../../../ui/js/runCostController.js'
import { recStep, recordRow } from './recordRows.mjs'

const RUN_A = 'defect-verify/BCIN-1/20261121T0100Z-claude'
const RUN_B = 'defect-verify/BCED-2/20261118T0100Z-claude'
const step = (name, usd, patch = {}) => ({ name, status: 'done', wallMs: 90000, aiMs: 30000, gateWaitMs: 0, tokens: usd * 1e6, usd, usdSource: 'priced', shared: false, ...patch })

const costSteps = {
  rateAsOf: '2026-08-26',
  steps: [
    { name: 'build-inclusion', kind: 'step', runs: 1, tokens: 500000, usd: 0.5, usdSources: ['priced'], wallMs: 90000, aiMs: 30000, gateWaitMs: 0 },
    { name: 'approve-cases', kind: 'step', runs: 1, tokens: 0, usd: 0, usdSources: ['priced'], wallMs: 0, aiMs: 0, gateWaitMs: 600000 },
    { name: '(between steps)', kind: 'between', runs: 1, tokens: 100000, usd: 0.1, usdSources: ['priced'], wallMs: 0, gateWaitMs: 0 },
    { name: '(not recorded)', kind: 'step', runs: 1, tokens: null, usd: 7.96, usdSources: ['backfill'], wallMs: null, gateWaitMs: null },
  ],
  runs: [
    { runtime: 'claude', runDir: RUN_A, key: 'BCIN-1', sessionId: 's1', skill: 'defect-verify', startedAt: '2026-11-21T01:00:00Z', stepsFrom: 'trace', reason: null, sharedWith: [],
      record: `${RUN_A}/metrics/BCIN-1.json`, totals: { wallMs: 90000, aiMs: 40000, gateWaitMs: 600000, tokens: 600000, usd: 0.6, usdSource: 'priced', unpricedModels: [] },
      steps: [step('build-inclusion', 0.5), step('approve-cases', 0, { wallMs: 0, gateWaitMs: 600000 }), step('(between steps)', 0.1, { status: 'between', wallMs: 0 })] },
    { runtime: 'claude', runDir: RUN_B, key: 'BCED-2', sessionId: 'old1', skill: 'defect-verify', startedAt: '2026-11-18T01:00:00Z', stepsFrom: 'none', reason: 'STEPS_NOT_RECORDED', sharedWith: [],
      record: `${RUN_B}/metrics/BCED-2.json`, totals: { wallMs: null, aiMs: null, gateWaitMs: null, tokens: null, usd: 7.96, usdSource: 'backfill', unpricedModels: [] },
      steps: [step('(not recorded)', 7.96, { usdSource: 'backfill', tokens: null, aiMs: null, wallMs: null, gateWaitMs: null })] },
  ],
  sessions: [],
}
const fn = { id: 'defect-verify', costSteps }

const render = () => { document.body.innerHTML = `<main>${costStepsSection(fn, {})}</main><dialog id="evidence-dialog"></dialog>` }
const rowsOf = (selector) => [...document.querySelectorAll(`${selector} tbody tr`)]
const cellTexts = (tr) => [...tr.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim())

describe('Cost by step table (jsdom)', () => {
  afterEach(() => { document.body.innerHTML = '' })

  it('one row per step with runs, tokens, USD, AI time, wall and gate wait; priced values say so with the rate date', () => {
    render()
    expect(document.querySelector('#h-defect-verify-cost-steps').textContent).toBe('Cost by step')
    const heads = [...document.querySelectorAll('.cost-steps-table thead th')].map((th) => th.textContent)
    expect(heads).toEqual(['Step', 'Runs', 'Tokens', 'USD', 'AI time', 'Wall', 'Gate wait'])
    const [build, gate] = rowsOf('.cost-steps-table')
    expect(cellTexts(build)).toEqual(['build-inclusion', '1', '500.0k', '$0.50 priced', '30 s', '2 min', '—'])
    expect(cellTexts(gate)).toEqual(['approve-cases', '1', '0', '$0.00 priced', '—', '—', '10 min'])
    expect(build.querySelector('.chip-priced').getAttribute('title')).toContain('rate table as of 2026-08-26')
  })
  // T43B (owner decision 4): a row with an unknown-cost record shows the known sum and its coverage, as Spend does.
  it('a step row covering only some records shows the known sum with "k of n records reported"; a full row has no note', () => {
    const partial = { ...fn, costSteps: { ...costSteps, steps: [{ ...costSteps.steps[0], usd: 0.4, usdSources: ['backfill'], usdCoverage: { k: 2, n: 3 } }, { ...costSteps.steps[1], usdCoverage: { k: 1, n: 1 } }] } }
    document.body.innerHTML = `<main>${costStepsSection(partial, {})}</main>`
    const [build, gate] = rowsOf('.cost-steps-table')
    expect(cellTexts(build)[3]).toBe('$0.40 (2 of 3 records reported)')
    expect(cellTexts(gate)[3]).toBe('$0.00 priced')
  })
  it('the section never claims the Spend is reported only (a priced step counts too: D1, D9)', () => {
    render()
    const head = document.querySelector('.section-head').textContent
    expect(head).not.toContain('reported session total')
    expect(head).toContain('A step\'s USD is "priced" when it comes from tokens and the repo rate table')
  })
  it('the runs table lists each run with its source and a Cost button; AI time is the run\'s aiMs, wall its own column', () => {
    render()
    const runs = rowsOf('.cost-runs-table')
    expect(cellTexts(runs[0]).slice(3, 8)).toEqual(['600.0k', '$0.60 priced', '40 s', '2 min', '10 min'])
    expect(runs.map((tr) => tr.querySelector('th').textContent)).toEqual([expect.stringContaining('BCIN-1'), expect.stringContaining('BCED-2')])
    expect(cellTexts(runs[1]).slice(2, 5)).toEqual(['not recorded', '—', '$7.96'])
    expect(runs[0].querySelector('[data-run-cost]').dataset.runCost).toBe(`claude:s1|${RUN_A}`)
  })
  it('nothing in span → a note, no table', () => {
    document.body.innerHTML = costStepsSection({ id: 'defect-verify', costSteps: { steps: [], runs: [], sessions: [], rateAsOf: null } }, {})
    expect(document.querySelector('.cost-steps-table')).toBeNull()
    expect(document.body.textContent).toContain('No run in this span.')
  })
})

// SPEC-nft-tab-layout L3: one data-driven note under the step table says what "(not recorded)" is, with its share.
describe('Cost by step: the (not recorded) note (jsdom)', () => {
  afterEach(() => { document.body.innerHTML = '' })
  const noteOf = () => document.querySelector('.cost-steps-note')
  const textOf = (el) => el.textContent.replace(/\s+/g, ' ').trim()

  it('a (not recorded) row → one note under the table with its records, its USD and the table total', () => {
    render()
    expect(document.querySelectorAll('.cost-steps-note')).toHaveLength(1)
    expect(textOf(noteOf())).toBe('(not recorded) is the cost of 1 record that carries no step trace: $7.96 of $8.56. Today that is the backfilled history; runs that write a stage trace split into steps.')
    expect(document.querySelector('.cost-steps-table').closest('.table-scroll').nextElementSibling).toBe(noteOf())
  })
  it('N is the row\'s record count (usdCoverage.n), $X and $Y come from the data', () => {
    const steps = [{ ...costSteps.steps[0], usd: 17.93 }, { ...costSteps.steps[3], runs: 9, usd: 525.23, usdCoverage: { k: 9, n: 9 } }]
    document.body.innerHTML = costStepsSection({ ...fn, costSteps: { ...costSteps, steps } }, {})
    expect(textOf(noteOf())).toContain('the cost of 9 records that carry no step trace: $525.23 of $543.16.')
  })
  it('no (not recorded) row → no note', () => {
    const steps = costSteps.steps.filter((s) => s.name !== '(not recorded)')
    document.body.innerHTML = costStepsSection({ ...fn, costSteps: { ...costSteps, steps } }, {})
    expect(noteOf()).toBeNull()
  })
  // One record split across stages yields a "(not recorded)" row per stage, so a record count would over-count.
  it('a stage view with (not recorded) rows in two stages → no note', () => {
    const row = (name, usd, stage, kind = 'step') => ({ name, kind, stage, runs: 1, tokens: null, usd, usdSources: ['backfill'], usdCoverage: { k: 1, n: 1 }, wallMs: null, gateWaitMs: null })
    const steps = [row('analyze', 3, 'analyze', 'stage'), row('gather', 1, 'analyze'), row('(not recorded)', 2, 'analyze'), row('file', 1, 'file', 'stage'), row('(not recorded)', 1, 'file')]
    document.body.innerHTML = costStepsSection({ id: 'automation-review', costSteps: { ...costSteps, steps } }, {})
    expect(document.querySelector('.cost-steps-table')).not.toBeNull()
    expect(noteOf()).toBeNull()
  })
})

describe('per-run cost panel (jsdom)', () => {
  beforeAll(() => {
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true }
    bindRunCost()
  })
  afterEach(() => { document.body.innerHTML = '' })

  it('a run row opens its panel in the evidence dialog: its steps, its total and its record', () => {
    render()
    document.querySelector(`[data-run-cost="claude:s1|${RUN_A}"]`).click()
    const dialog = document.getElementById('evidence-dialog')
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector('#evidence-title').textContent).toContain('BCIN-1')
    const heads = [...dialog.querySelectorAll('.run-cost-steps tbody th')]
    expect(heads.map((th) => th.textContent)).toEqual(['build-inclusion', 'approve-cases', '(between steps)', 'Run total'])
    expect([...dialog.querySelectorAll('.run-cost-steps thead th')].map((th) => th.textContent)).toEqual(['Step', 'Tokens', 'USD', 'AI time', 'Wall', 'Gate wait'])
    expect(cellTexts(dialog.querySelector('.run-cost-total')).slice(3, 5)).toEqual(['40 s', '2 min'])
    expect(dialog.textContent).toContain(`Cost from this run's task-metric record ${RUN_A}/metrics/BCIN-1.json`)
    expect(dialog.querySelector('.run-cost-recon')).toBeNull()
  })
  // T41: Cost by step reads the records (T38); the copy says so and never that sessions are split or add up.
  it('the section copy says the steps are the records\' and add up to the Spend; it names no session', () => {
    render()
    const head = document.querySelector('.section-head').textContent
    expect(head).toContain('from its task-metric record')
    expect(head).toContain('add up to the Spend above')
    expect(head).not.toMatch(/session/i)
  })
  it('a run with no steps says they were not recorded and that its cost is the record\'s total', () => {
    document.body.innerHTML = runCostPanel(costSteps.runs[1], costSteps.rateAsOf)
    expect(document.body.textContent).toContain('Steps not recorded')
    expect(document.body.textContent).toContain('Its cost is the record\'s total.')
    expect(document.body.textContent).toContain(`${RUN_B}/metrics/BCED-2.json`)
    expect(document.querySelector('.run-cost-steps')).toBeNull()
  })
  it('every run-supplied string is escaped', () => {
    const hostile = { ...costSteps.runs[0], runDir: 'defect-verify/X-1/<img src=x onerror=1>', steps: [step('<b>x</b>', 0.1)] }
    document.body.innerHTML = runCostPanel({ ...hostile, record: '<script>x</script>' }, '2026-08-26')
    expect(document.querySelectorAll('img, script').length).toBe(0)
    expect(document.querySelector('.run-cost-steps tbody th').textContent).toBe('<b>x</b>')
  })
})

describe('Automation review → Cost by stage (jsdom)', () => {
  const RUN = 'automation-review/20261121T0100Z-lib'
  const sub = (name, usd, stage, kind = 'step') => ({ name, kind, stage, runs: 1, tokens: usd * 1e6, usd, usdSources: ['priced'], wallMs: 60000, gateWaitMs: 0 })
  const stageRun = (stage, runKey, steps, startedAt) => ({
    runtime: 'claude', runDir: RUN, runKey, key: null, stage, sessionId: 'a1', skill: 'x', startedAt, stepsFrom: 'trace', reason: null, sharedWith: [],
    totals: { wallMs: 60000, gateWaitMs: 0, tokens: 1e6, usd: steps.reduce((a, x) => a + x.usd, 0), usdSource: 'priced', unpricedModels: [] }, steps,
  })
  const staged = {
    rateAsOf: '2026-11-22',
    steps: [
      { ...sub('analyze', 1.5, 'analyze', 'stage'), runs: 1 }, sub('gather', 0.5, 'analyze'), sub('judge', 1, 'analyze'),
      sub('hand check', 2, 'hand check', 'stage'), sub('hand', 2, 'hand check'),
    ],
    runs: [
      stageRun('hand check', `${RUN}#hand`, [step('hand', 2)], '2026-11-21T02:00:00Z'),
      stageRun('analyze', RUN, [step('gather', 0.5), step('judge', 1)], '2026-11-21T01:00:00Z'),
    ],
    sessions: [],
  }
  const renderStaged = () => { document.body.innerHTML = `<main>${costStepsSection({ id: 'automation-review', costSteps: staged }, {})}</main><dialog id="evidence-dialog"></dialog>` }
  beforeAll(() => {
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true }
  })
  afterEach(() => { document.body.innerHTML = '' })

  it('the heading says Cost by stage; each stage is a header row with its subtotal, followed by its own steps', () => {
    renderStaged()
    expect(document.querySelector('#h-automation-review-cost-steps').textContent).toBe('Cost by stage')
    const trs = rowsOf('.cost-steps-table')
    expect(trs.map((tr) => [tr.className, cellTexts(tr)[0]])).toEqual([
      ['stage-row', 'analyze'], ['stage-step', 'gather'], ['stage-step', 'judge'], ['stage-row', 'hand check'], ['stage-step', 'hand'],
    ])
    expect(cellTexts(trs[0])).toEqual(['analyze', '1', '1.5M', '$1.50 priced', '—', '1 min', '—'])
  })
  it('the runs table names each run\'s stage; two stages of one run folder open their own panels', () => {
    renderStaged()
    bindRunCost()
    const runs = rowsOf('.cost-runs-table')
    expect(runs.map((tr) => cellTexts(tr)[1])).toEqual(['hand check', 'analyze'])
    document.querySelector(`[data-run-cost="claude:a1|${RUN}#hand"]`).click()
    const dialog = document.getElementById('evidence-dialog')
    expect(dialog.querySelector('#evidence-title').textContent).toContain(RUN)
    expect(dialog.textContent).toContain('stage hand check')
    expect([...dialog.querySelectorAll('.run-cost-steps tbody th')].map((th) => th.textContent)).toEqual(['hand', 'Run total'])
  })
})


// Review finding 5c: the real path, record rows → costSteps() → the rendered section, with no hand-built view.
describe('Cost by step from task-metric records (jsdom)', () => {
  const dir = (key) => `defect-verify/${key}/20261121T0100Z-claude`
  const verify = (key, steps, opts = {}) => recordRow({ skill: 'defect-verify', taskType: 'defect_verification', runDir: dir(key), taskId: key, steps, context: { jira_key: key, session_id: `s-${key}`, runtime: 'claude' }, ...opts })
  const rows = [verify('BCIN-1', [recStep('read-ticket', 0.25)]), verify('BCIN-2', [recStep('read-ticket', null)], { costUsd: null })]
  const view = costStepsOf(rows, { skills: new Set(['defect-verify']) })
  beforeAll(() => {
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true }
    bindRunCost()
  })
  afterEach(() => { document.body.innerHTML = '' })

  it('a step row with one unknown-cost record shows the known sum and "1 of 2 records reported"', () => {
    document.body.innerHTML = `<main>${costStepsSection({ id: 'defect-verify', costSteps: view }, {})}</main>`
    const [row] = rowsOf('.cost-steps-table')
    expect(cellTexts(row).slice(0, 4)).toEqual(['read-ticket', '2', '—', '$0.25 (1 of 2 records reported)'])
    expect(rowsOf('.cost-runs-table')).toHaveLength(2)
  })
  it('a run\'s panel names the record its cost comes from', () => {
    document.body.innerHTML = `<main>${costStepsSection({ id: 'defect-verify', costSteps: view }, {})}</main><dialog id="evidence-dialog"></dialog>`
    document.querySelector(`[data-run-cost="claude:s-BCIN-1|${dir('BCIN-1')}/metrics/BCIN-1.json"]`).click()
    expect(document.getElementById('evidence-dialog').textContent).toContain(`task-metric record ${dir('BCIN-1')}/metrics/BCIN-1.json`)
  })
})
