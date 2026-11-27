// @vitest-environment jsdom
// Defect verify → Cost by step and the per-run cost panel (SPEC-verify-areview-cost §4.1, §3 rule 3).
// The table and the panel render for real into jsdom; the controller opens a run's panel in the
// evidence dialog from the template beside its row. No mocks: the data is already on the page.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { costStepsSection } from '../../../ui/js/render/fnCostSteps.js'
import { runCostPanel } from '../../../ui/js/render/runCostPanel.js'
import { bindRunCost } from '../../../ui/js/runCostController.js'

const RUN_A = 'defect-verify/BCIN-1/20261121T0100Z-claude'
const RUN_B = 'defect-verify/BCED-2/20261118T0100Z-claude'
const step = (name, usd, patch = {}) => ({ name, status: 'done', wallMs: 90000, aiMs: 30000, gateWaitMs: 0, tokens: usd * 1e6, usd, usdSource: 'priced', shared: false, ...patch })

const costSteps = {
  rateAsOf: '2026-08-26',
  steps: [
    { name: 'build-inclusion', kind: 'step', runs: 1, tokens: 500000, usd: 0.5, usdSources: ['priced'], wallMs: 90000, aiMs: 30000, gateWaitMs: 0 },
    { name: 'approve-cases', kind: 'step', runs: 1, tokens: 0, usd: 0, usdSources: ['priced'], wallMs: 0, aiMs: 0, gateWaitMs: 600000 },
    { name: '(between steps)', kind: 'between', runs: 1, tokens: 100000, usd: 0.1, usdSources: ['priced'], wallMs: 0, gateWaitMs: 0 },
    { name: '(shared)', kind: 'shared', runs: 2, tokens: 200000, usd: 0.2, usdSources: ['priced'], wallMs: null, gateWaitMs: null },
    { name: 'steps not recorded', kind: 'not-recorded', runs: 3, tokens: null, usd: 7.96, usdSources: ['reported'], wallMs: null, gateWaitMs: null,
      sessions: [{ runtime: 'claude', sessionId: 'old1', runs: 3, usd: 7.96, usdSource: 'reported' }] },
  ],
  runs: [
    { runtime: 'claude', runDir: RUN_A, key: 'BCIN-1', sessionId: 's1', skill: 'defect-verify', startedAt: '2026-11-21T01:00:00Z', stepsFrom: 'trace', reason: null, sharedWith: [],
      totals: { wallMs: 90000, aiMs: 40000, gateWaitMs: 600000, tokens: 600000, usd: 0.6, usdSource: 'priced', unpricedModels: [] },
      steps: [step('build-inclusion', 0.5), step('approve-cases', 0, { wallMs: 0, gateWaitMs: 600000 }), step('(between steps)', 0.1, { status: 'between', wallMs: 0 }), step('(shared)', 0.2, { status: 'shared', shared: true, wallMs: 0 })] },
    { runtime: 'claude', runDir: RUN_B, key: 'BCED-2', sessionId: 'old1', skill: 'defect-verify', startedAt: '2026-11-18T01:00:00Z', stepsFrom: 'none', reason: 'STEPS_NOT_RECORDED', sharedWith: [], totals: null, steps: [] },
  ],
  sessions: [
    { runtime: 'claude', sessionId: 's1', runs: 2, notRecordedRuns: 0, total: 1.2, usdSource: 'priced', reportedUsd: 1.31, runsSum: 0.9, shared: 0.2, restOfSession: 0.1, notRecorded: 0, wholeSessionUnsplit: false, reconciles: true, rateAsOf: '2026-08-26' },
    { runtime: 'claude', sessionId: 'old1', runs: 3, notRecordedRuns: 3, total: 7.96, usdSource: 'reported', reportedUsd: 7.96, runsSum: 0, shared: null, restOfSession: null, notRecorded: 7.96, wholeSessionUnsplit: true, reconciles: true, rateAsOf: null },
  ],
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
  it('"(shared)" and "steps not recorded" rows; the legacy session shows its cost once with how many runs share it', () => {
    render()
    const texts = rowsOf('.cost-steps-table').map((tr) => cellTexts(tr)[0])
    expect(texts).toContain('(between steps)')
    expect(texts).toContain('(shared)')
    const notRecorded = rowsOf('.cost-steps-table').find((tr) => tr.textContent.includes('steps not recorded'))
    expect(cellTexts(notRecorded).slice(1, 4)).toEqual(['3', '—', '$7.96'])
    expect(notRecorded.querySelector('.chip-priced')).toBeNull()
    const sub = notRecorded.nextElementSibling
    expect(sub.classList.contains('subrow')).toBe(true)
    expect(sub.textContent).toContain('old1')
    expect(sub.textContent).toContain('$7.96, shared by 3 runs')
  })
  it('the runs table lists each run with its source and a Cost button; AI time is the run\'s aiMs, wall its own column', () => {
    render()
    const runs = rowsOf('.cost-runs-table')
    expect(cellTexts(runs[0]).slice(3, 8)).toEqual(['600.0k', '$0.60 priced', '40 s', '2 min', '10 min'])
    expect(runs.map((tr) => tr.querySelector('th').textContent)).toEqual([expect.stringContaining('BCIN-1'), expect.stringContaining('BCED-2')])
    expect(cellTexts(runs[1])).toContain('not recorded')
    expect(runs[0].querySelector('[data-run-cost]').dataset.runCost).toBe(`claude:s1|${RUN_A}`)
  })
  it('nothing in span → a note, no table', () => {
    document.body.innerHTML = costStepsSection({ id: 'defect-verify', costSteps: { steps: [], runs: [], sessions: [], rateAsOf: null } }, {})
    expect(document.querySelector('.cost-steps-table')).toBeNull()
    expect(document.body.textContent).toContain('No run in this span.')
  })
})

describe('per-run cost panel (jsdom)', () => {
  beforeAll(() => {
    globalThis.CSS ??= { escape: (value) => String(value).replace(/["\\]/g, '\\$&') }
    HTMLDialogElement.prototype.showModal ??= function showModal() { this.open = true }
    bindRunCost()
  })
  afterEach(() => { document.body.innerHTML = '' })

  it('a run row opens its panel in the evidence dialog: its steps and its session reconciled', () => {
    render()
    document.querySelector(`[data-run-cost="claude:s1|${RUN_A}"]`).click()
    const dialog = document.getElementById('evidence-dialog')
    expect(dialog.open).toBe(true)
    expect(dialog.querySelector('#evidence-title').textContent).toContain('BCIN-1')
    const heads = [...dialog.querySelectorAll('.run-cost-steps tbody th')]
    expect(heads.map((th) => th.firstChild.textContent)).toEqual(['build-inclusion', 'approve-cases', '(between steps)', '(shared)', 'Run total'])
    expect([...dialog.querySelectorAll('.run-cost-steps thead th')].map((th) => th.textContent)).toEqual(['Step', 'Tokens', 'USD', 'AI time', 'Wall', 'Gate wait'])
    expect(cellTexts(dialog.querySelector('.run-cost-total')).slice(3, 5)).toEqual(['40 s', '2 min'])
    expect(heads[3].textContent).toContain('not in this run\'s total')
    const recon = dialog.querySelector('.run-cost-recon').textContent.replace(/\s+/g, ' ')
    expect(recon).toContain('Runs (2): $0.90')
    expect(recon).toContain('(shared), once: $0.20')
    expect(recon).toContain('Rest of session: $0.10')
    expect(recon).toContain('Not recorded: $0.00')
    expect(recon).toContain('Session total (priced): $1.20')
    expect(recon).toContain('adds up')
    expect(recon).toContain('reported by the runtime: $1.31')
  })
  it('one run in two sessions opens each session\'s own panel (panels are keyed by session and run)', () => {
    const again = { ...costSteps.runs[0], sessionId: 's2', totals: { ...costSteps.runs[0].totals, usd: 0.3 } }
    const two = { ...costSteps, runs: [costSteps.runs[0], again], sessions: [...costSteps.sessions, { ...costSteps.sessions[0], sessionId: 's2', total: 0.3 }] }
    document.body.innerHTML = `<main>${costStepsSection({ id: 'defect-verify', costSteps: two }, {})}</main><dialog id="evidence-dialog"></dialog>`
    document.querySelector(`[data-run-cost="claude:s2|${RUN_A}"]`).click()
    const dialog = document.getElementById('evidence-dialog')
    expect(dialog.querySelector('.dialog-head').textContent).toContain('s2')
    expect(dialog.querySelector('.run-cost-total').textContent).toContain('$0.30')
  })
  // T41: Cost by step reads the records (T38); the copy says so and never that sessions are split or add up.
  it('the section copy says the steps are the records\' and add up to the Spend; it names no session', () => {
    render()
    const head = document.querySelector('.section-head').textContent
    expect(head).toContain('from its task-metric record')
    expect(head).toContain('add up to the Spend above')
    expect(head).not.toMatch(/session/i)
  })
  it('a legacy run says its steps were not recorded and shows the session cost once, shared by its runs', () => {
    const html = runCostPanel(costSteps.runs[1], costSteps.sessions[1], costSteps.rateAsOf)
    document.body.innerHTML = html
    expect(document.body.textContent).toContain('Steps not recorded')
    expect(document.body.textContent.replace(/\s+/g, ' ')).toContain('the whole session ($7.96) is shown once, shared by its 3 runs')
    expect(document.querySelector('.run-cost-steps')).toBeNull()
  })
  it('a session that does not add up says so; an unknown part is never shown as $0', () => {
    const off = { ...costSteps.sessions[0], restOfSession: null, reconciles: false }
    document.body.innerHTML = runCostPanel(costSteps.runs[0], off, '2026-08-26')
    const recon = document.querySelector('.run-cost-recon').textContent.replace(/\s+/g, ' ')
    expect(recon).toContain('Rest of session: unknown')
    expect(recon).toContain('does not add up')
  })
  it('every run-supplied string is escaped', () => {
    const hostile = { ...costSteps.runs[0], runDir: 'defect-verify/X-1/<img src=x onerror=1>', steps: [step('<b>x</b>', 0.1)] }
    document.body.innerHTML = runCostPanel(hostile, costSteps.sessions[0], '2026-08-26')
    expect(document.querySelectorAll('img').length).toBe(0)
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
    sessions: [{ runtime: 'claude', sessionId: 'a1', runs: 2, notRecordedRuns: 0, total: 3.5, usdSource: 'priced', reportedUsd: null, runsSum: 3.5, shared: 0, restOfSession: 0, notRecorded: 0, wholeSessionUnsplit: false, reconciles: true, rateAsOf: '2026-11-22' }],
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
    expect([...dialog.querySelectorAll('.run-cost-steps tbody th')].map((th) => th.firstChild.textContent)).toEqual(['hand', 'Run total'])
  })
})

