// @vitest-environment jsdom
// The Formal verification visuals (SPEC-scorecard-formal-tab §3, §4): inline SVG from pure render functions,
// each with an accessible name and a <table> fallback; unknown values read "not recorded", never 0.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { formalTlaVisual } from '../../../ui/js/render/formalTla.js'
import { formalPbtVisual } from '../../../ui/js/render/formalPbt.js'
import { formalCostVisual } from '../../../ui/js/render/formalCost.js'
import { formalBaseVisual } from '../../../ui/js/render/formalBase.js'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { formalLedger } from './formalLedger.mjs'

const MIN = 60_000
const step = (name, usd, aiMs, extra = {}) => ({ name, usd, aiMs, wallMs: aiMs, gateWaitMs: 0, tokens: { input: usd * 1000 }, ...extra })
const runCost = {
  id: 'run-cost:claude:s1:qa-test-plan/BCIN-6386-formal', lane: 'run-cost', date: '2026-11-24', project: null, view: null, job: null, model: null,
  source: { kind: 'usage-claude', ref: 'r', hash: null, readAt: '2026-11-25T00:00:00Z' },
  facts: {
    skill: 'qa-test-plan', runDir: 'qa-test-plan/BCIN-6386-formal', sessionId: 's1', stepsFrom: 'trace',
    steps: [step('sources', 1.25, 15 * MIN), step('draft', 2.5, 30 * MIN), step('model-author', 4.75, 42 * MIN), step('model-run', 0.5, 8 * MIN), step('coverage', 0.75, 9 * MIN), step('owner-review', 0, 0, { gateWaitMs: 70 * MIN })],
    totals: { usd: 9.75, aiMs: 104 * MIN, tokens: { input: 9750 } },
  },
}
const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger([runCost]), '2026-11-30').body
const fn = body.functions.find((f) => f.id === 'formal-verification')
const dom = (html) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}

// Every visual: a figure named by its caption, at least one SVG with an accessible name, a table fallback.
const expectAccessible = (host, name) => {
  const figure = host.querySelector('figure.fv-visual')
  expect(figure).not.toBeNull()
  const caption = host.querySelector(`#${figure.getAttribute('aria-labelledby')}`)
  expect(caption.textContent).toContain(name)
  const svgs = [...host.querySelectorAll('svg:not(.fv-defs)')]
  expect(svgs.length).toBeGreaterThan(0)
  svgs.forEach((svg) => {
    expect(svg.getAttribute('role')).toBe('img')
    expect(svg.getAttribute('aria-label')).toBeTruthy()
  })
  expect(host.querySelector('details table')).not.toBeNull()
  expect(host.innerHTML).not.toMatch(/NaN|undefined|Infinity/)
}

describe('What TLA+ did: a funnel per plan', () => {
  const host = dom(formalTlaVisual(fn.formal))

  it('is accessible and has its table fallback', () => expectAccessible(host, 'TLA+ funnel'))

  it('states → arrows → covered and not tested → results → where they went, with machine time and able to fail', () => {
    const text = host.textContent
    ;['214,772', '46 arrows', '38 covered', '6 not tested', '2 unmapped', '6 results', 'Q 1', 'BG 2', 'none 1', '4 min', 'over 3 TLC runs', 'INV_RemoveFromReportGone'].forEach((t) => expect(text).toContain(t))
    const rows = [...host.querySelectorAll('details table tbody tr')].map((tr) => tr.cells[0].textContent)
    expect(rows).toEqual(['Distinct states', 'Arrows', 'Covered by a case', 'Not tested', 'Unmapped', 'Results', 'Went to a question', 'Went to an alignment row', 'Went to a case', 'Went to a BG row', 'Went nowhere'])
  })

  it('a plan with nothing recorded shows "not recorded", never 0', () => {
    const empty = dom(formalTlaVisual({ plans: [{ folder: 'X-1', key: 'X-1', funnel: { states: null, statesGenerated: null, arrows: null, covered: null, notTested: null, unmapped: null, results: 0, went: { question: 0, alignment: 0, case: 0, backlog: 0, none: 0 } }, tlc: { runs: 0, machineMs: null, coverageMs: null, ableToFail: { hit: false, code: 'no-able-to-fail-run', rules: [] } } }] }))
    expect(empty.textContent).toContain('not recorded')
    expect(empty.querySelector('details table tbody tr td:nth-child(2)').textContent).toBe('not recorded')
  })

  it('no plan with a model: one line, no empty chart', () => {
    expect(formalTlaVisual({ plans: [] })).toContain('No plan with a behavior model in this span.')
  })
})

describe('What PBT did: one row per run', () => {
  const host = dom(formalPbtVisual(fn.formal))

  it('is accessible and has its table fallback', () => expectAccessible(host, 'PBT runs'))

  it('an actions bar per run with violation markers coloured by triage; surface runs are marked', () => {
    const rows = host.querySelectorAll('.fv-pbt-row')
    expect(rows).toHaveLength(5)
    expect(host.querySelectorAll('.fv-pbt-row .fv-surface-run')).toHaveLength(4)
    // One marker per violated property, coloured by its triage; user-visible ones are filled.
    expect(host.querySelectorAll('svg.fv-marks [data-triage="real"]')).toHaveLength(1)
    expect(host.querySelectorAll('svg.fv-marks [data-triage="lead"]')).toHaveLength(3)
    expect(host.querySelectorAll('svg.fv-marks [data-triage="untriaged"]')).toHaveLength(6)
    expect(host.querySelectorAll('svg.fv-marks [data-user-visible="true"]')).toHaveLength(4)
    expect(host.textContent).toContain('replay 0/3: did not pass')
    expect(host.textContent).toContain('replay 2/3: passed')
    // The run-level verdict: M1b broke nothing and is still a tool verdict.
    expect([...host.querySelectorAll('.fv-verdict')].map((v) => v.textContent)).toEqual(['verdict: tool', 'verdict: lead', 'verdict: lead', 'verdict: tool', 'verdict: real'])
  })

  it('a run with unknown actions reads not recorded', () => {
    const run = { ...fn.formal.runs[0], clicks: null, inputs: null }
    expect(dom(formalPbtVisual({ runs: [run] })).textContent).toContain('actions not recorded')
  })

  it.each([
    [{ clicks: null, inputs: 15 }, 'clicks not recorded', '15 inputs', /\b0 clicks/],
    [{ clicks: 430, inputs: null }, 'inputs not recorded', '430 clicks', /\b0 inputs/],
  ])('partial-null actions %j: the unknown half reads not recorded, never 0', (actions, unknown, known, zero) => {
    const host = dom(formalPbtVisual({ runs: [{ ...fn.formal.runs[0], ...actions }] }))
    const text = [host.textContent, ...[...host.querySelectorAll('[aria-label]')].map((e) => e.getAttribute('aria-label'))].join(' | ')
    expect(text).toContain(unknown)
    expect(text).toContain(known)
    expect(text).not.toMatch(zero)
  })
})

describe('Where the extra goes: stacked steps, owner time, side by side', () => {
  const host = dom(formalCostVisual(fn.formal))

  it('is accessible and has its table fallback', () => expectAccessible(host, 'Cost by step'))

  it('a USD · tokens · AI time toggle, one stacked bar per measure, the model steps highlighted', () => {
    expect([...host.querySelectorAll('.fv-toggle input[type="radio"]')].map((i) => i.value)).toEqual(['usd', 'tokens', 'ai'])
    expect(host.querySelector('.fv-toggle input[value="usd"]').checked).toBe(true)
    expect(host.querySelectorAll('.fv-measure')).toHaveLength(3)
    expect(host.querySelectorAll('.fv-measure-usd svg [data-model="true"]')).toHaveLength(3)
    expect(host.textContent).toContain('Model steps $6.00 of $9.75 (62%)')
  })

  it('owner time: the gate wall time beside the minutes the owner reported', () => {
    const owner = host.querySelector('.fv-owner')
    expect(owner.textContent).toContain('gate open 70 min')
    expect(owner.textContent).toContain('reported 25 min')
  })

  it('side by side BCIN-6386 vs BCIN-6386-formal: cases, questions, alignment rows, USD and time', () => {
    const side = host.querySelector('.fv-side')
    expect(side.textContent).toContain('BCIN-6386-formal')
    ;['Cases', 'Questions', 'Alignment rows', 'USD', 'AI time'].forEach((m) => expect(side.textContent).toContain(m))
    expect(side.textContent).toContain('30')
    expect(side.textContent).toContain('34')
    expect(side.textContent).toContain('not recorded')
  })

  it('no traced plan run: one line instead of a chart', () => {
    expect(formalCostVisual({ planRuns: [], sideBySide: [] })).toContain('No qa-test-plan run with a recorded cost in this span.')
  })
})

describe('Base health: a card per surface', () => {
  const host = dom(formalBaseVisual(fn.formal))

  it('is accessible and has its table fallback', () => expectAccessible(host, 'Base backlog'))

  it('contract, status, probe age, build, backlog by kind, the open rows listed', () => {
    const card = host.querySelector('.fv-surface')
    ;['report-editor', 'R1', 'active', 'probed 2026-11-24', 'build not recorded', '15 open', '1 closed'].forEach((t) => expect(card.textContent).toContain(t))
    expect(card.querySelectorAll('.fv-open-items li')).toHaveLength(15)
    expect(card.querySelectorAll('svg [data-kind]').length).toBeGreaterThan(0)
  })
})

describe('the tab places each visual in its section', () => {
  it('eight figures, after the tiles of their section: the integration visuals sit after What TLA+ did', () => {
    const host = dom(functionPanel(fn))
    expect([...host.querySelectorAll('figure.fv-visual')].map((f) => f.id)).toEqual(['fv-tla', 'fv-heatmap', 'fv-walks', 'fv-rules', 'fv-story', 'fv-pbt', 'fv-cost', 'fv-base'])
    const sections = [...host.querySelectorAll('section.section')].filter((s) => s.querySelector('figure.fv-visual'))
    expect(sections.map((s) => s.querySelector('h2').textContent)).toEqual(['What TLA+ did', 'Which arrows each plan tests', 'What the rules say', 'What PBT did', 'Where the extra goes', 'Base health'])
  })

  it('a section with no metric tiles has no empty tile grid', () => {
    const host = dom(functionPanel(fn))
    const heat = [...host.querySelectorAll('section.section')].find((s) => s.querySelector('#fv-heatmap'))
    expect(heat.querySelector('.tile-grid')).toBeNull()
  })
})
