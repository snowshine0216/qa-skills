// @vitest-environment jsdom
// New feature test → Cost by feature → round (SPEC-plan-run-metrics M5 UI). Pure HTML from the /api/functions
// featureRounds block: a feature table sortable by USD, one stacked bar per round when a row is chosen, a
// USD · tokens · AI time · machine time toggle, a time bar per round and a table fallback.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { featureRounds } from '../../lib/ui/featureRounds.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { featureRoundsSection } from '../../../ui/js/render/fnFeatureRounds.js'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { featureRoundRows } from './featureRoundsFixtures.mjs'

const step = (name, group, usd, machine = null) => ({ name, group, phase: null, status: 'ok', llm_cost_usd: usd, tokens: 100, ai_seconds: 10, wall_seconds: 10, machine_seconds: machine })
// A test run with lane, PBT and gate steps, and agent work outside every stamped session; and a row with no feature key.
const [, run] = featureRoundRows
const laneRun = { ...run, id: 'task-metric:qa-test-run:test_run:20261126-1200', facts: { ...run.facts, runId: '20261126-1200', roundId: 'BCIN-6386@run-20261126-1200', costUsd: 7,
  steps: [step('coordinator', 'agent', 1), step('lane-1', 'lane', 2), step('lane-2', 'lane', 2), step('pbt', 'pbt', 1.5, 90), step('owner-wait', 'gate', 0), step('(between steps)', 'unrecorded', 0.5)],
  context: { jira_key: 'BCIN-6386', unstamped_activity: 3 } } }
const noKey = { ...run, id: 'task-metric:qa-test-run:test_run:20261126-1300', facts: { ...run.facts, runId: '20261126-1300', roundId: null, jiraKey: null, costUsd: 2, context: { unstamped_activity: 0 } } }
const block = featureRounds([...featureRoundRows, laneRun, noKey], { filter: {} })

const dom = (html) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}
const host = dom(featureRoundsSection(block))
const featureBodies = () => [...host.querySelectorAll('tbody.fr-feature')]
const bodyOf = (key) => featureBodies().find((b) => b.dataset.feature === key)

describe('Cost by feature → round: the feature table', () => {
  it('one row per feature, in the API order, the no-feature row last and labelled "No feature"', () => {
    expect(featureBodies().map((b) => b.querySelector('tr.fr-row th').textContent.trim())).toEqual(['BCIN-6386', 'BCIN-1140', 'No feature'])
  })

  it('the columns: key, folders, USD by skill (plan, run, explore), TLA+, PBT, AI, machine, owner, both gates and k of n priced', () => {
    const heads = [...host.querySelectorAll('table.fr-table thead th')].map((th) => th.textContent.replace(/[▲▼]/g, '').trim())
    expect(heads).toEqual(['Feature', 'Folders', 'USD', 'Plan USD', 'Run USD', 'Explore USD', 'TLA+ USD', 'PBT USD', 'AI time', 'Machine time', 'Owner minutes', 'Plan gate', 'Run gate', 'Priced'])
    const cells = [...bodyOf('BCIN-6386').querySelectorAll('tr.fr-row td')].map((td) => td.textContent.trim())
    expect(cells[0]).toContain('BCIN-6386-formal')
    expect(cells.slice(1, 7)).toEqual(['$24.75', '$11.25', '$11.00', '$2.50', '$1.25', '$1.50'])
    expect(cells.at(-1)).toBe('4 of 4 priced')
    expect(bodyOf('BCIN-1140').querySelector('tr.fr-row td:last-child').textContent.trim()).toBe('0 of 1 priced')
  })

  it('the Folders cell lists plan folders only, never test-run ids; a feature with no plan folder reads —', () => {
    expect(bodyOf('BCIN-6386').querySelector('tr.fr-row td').textContent.trim()).toBe('BCIN-6386-formal')
    expect(bodyOf('').querySelector('tr.fr-row td').textContent.trim()).toBe('—')
  })

  it('an unknown total reads "not recorded", never $0', () => {
    const cells = [...bodyOf('BCIN-1140').querySelectorAll('tr.fr-row td')].map((td) => td.textContent.trim())
    expect(cells[1]).toBe('not recorded')
    expect(cells[2]).toBe('not recorded')
  })

  it('a partly priced feature reads "$X+ (k of n priced)" for the priced rounds\' USD; a fully priced column reads "$X"', () => {
    const unpriced = { ...run, id: 'task-metric:qa-test-run:test_run:20261126-1400', facts: { ...run.facts, runId: '20261126-1400', roundId: 'BCIN-6386@run-20261126-1400', costUsd: null, costSource: 'unavailable', steps: null } }
    const partial = dom(featureRoundsSection(featureRounds([...featureRoundRows, unpriced], { filter: {} })))
    const row = [...partial.querySelectorAll('tbody.fr-feature')].find((b) => b.dataset.feature === 'BCIN-6386')
    const cells = [...row.querySelectorAll('tr.fr-row td')].map((td) => td.textContent.trim())
    expect(cells.slice(1, 4)).toEqual(['$17.75+ (3 of 4 priced)', '$11.25', '$4.00+ (1 of 2 priced)'])
  })

  it('USD headers are sort buttons for the generic table sort; a USD sort keeps the no-feature row last', () => {
    expect(host.querySelector('button[data-sort-table="feature-rounds"][data-sort-column="usd"]')).not.toBeNull()
    const sorted = dom(featureRoundsSection(block, { sorts: { 'feature-rounds': { column: 'usd', dir: 'asc' } } }))
    expect([...sorted.querySelectorAll('tbody.fr-feature')].map((b) => b.dataset.feature)).toEqual(['BCIN-6386', 'BCIN-1140', ''])
    expect(sorted.querySelector('th[aria-sort="ascending"]').textContent).toContain('USD')
  })
})

describe('Cost by feature → round: a chosen row', () => {
  it('each feature row has a control that expands it; the detail row starts collapsed', () => {
    const pick = bodyOf('BCIN-6386').querySelector('input.fr-pick')
    expect(pick.type).toBe('radio')
    expect(pick.getAttribute('aria-label')).toContain('BCIN-6386')
    expect(bodyOf('BCIN-6386').querySelector('tr.fr-detail')).not.toBeNull()
    pick.checked = true
    expect(bodyOf('BCIN-6386').querySelector('input.fr-pick:checked')).not.toBeNull()
  })

  it('expands into one stacked bar per round, per measure, labelled with round, folder and skill version', () => {
    const usdBlock = bodyOf('BCIN-6386').querySelector('.fr-measure-usd')
    const labels = [...usdBlock.querySelectorAll('.fr-round .fv-label')].map((l) => l.textContent)
    expect(labels).toEqual(['plan r1 / skeleton → no decision', 'run 20261126-0952', 'run 20261126-1200', 'explore 20261127-101500'])
    expect(usdBlock.querySelectorAll('.fr-round svg.fv-bar')).toHaveLength(4)
    expect(usdBlock.textContent).toContain('BCIN-6386-formal · qa-test-plan 0.2.0')
    expect(usdBlock.querySelectorAll('.fr-round')[0].querySelectorAll('svg rect:not(.fv-track)')).toHaveLength(2)
  })

  it('a run round names its RUN_ID in the label only; its value text keeps the skill version, not the run id', () => {
    const value = bodyOf('BCIN-6386').querySelectorAll('.fr-measure-usd .fr-round .fv-value')[1].textContent
    expect(value).toContain('qa-test-run 0.2.0')
    expect(value).not.toContain('20261126-0952')
  })

  it('an explore round names its run id in the label only; its value text keeps the skill version (X7b)', () => {
    const value = bodyOf('BCIN-6386').querySelectorAll('.fr-measure-usd .fr-round .fv-value')[3].textContent
    expect(value).toContain('qa-test-explore 0.2.0')
    expect(value).not.toContain('20261127-101500')
  })

  it('a machine step (Bombadil) takes the machine-time colour, not an agent shade (X7b)', () => {
    expect(bodyOf('BCIN-6386').querySelector('.fr-measure-machine rect[data-step="bombadil"]').getAttribute('class')).toBe('fr-machine')
    expect(host.querySelector('.fr-section').textContent).toContain('machine time and machine steps (Bombadil)')
  })

  it('the detail content sits in a wrapper that stays inside the scroll viewport on narrow screens', () => {
    const cell = bodyOf('BCIN-6386').querySelector('tr.fr-detail > td')
    expect(cell.children).toHaveLength(1)
    expect(cell.firstElementChild.classList.contains('fr-detail-inner')).toBe(true)
    const css = readFileSync(resolve(import.meta.dirname, '../../../ui/styles/featureRounds.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = css.match(/\.fr-detail-inner\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/position:\s*sticky/)
    expect(rule).toMatch(/left:\s*0/)
    expect(rule).toMatch(/max-width:[^;]*100vw/)
  })

  it('TLA+ steps carry the fv-model class, PBT its own, lanes alternate, gate and unrecorded steps are muted', () => {
    const body = bodyOf('BCIN-6386')
    expect(body.querySelector('.fr-measure-usd rect[data-step="model-run"]').getAttribute('class')).toMatch(/^fv-model-\d$/)
    const lane = body.querySelector('.fr-measure-usd rect[data-step="lane-1"]').getAttribute('class')
    expect(lane).not.toBe(body.querySelector('.fr-measure-usd rect[data-step="lane-2"]').getAttribute('class'))
    expect(body.querySelector('.fr-measure-usd rect[data-step="pbt"]').getAttribute('class')).toBe('fr-pbt')
    expect(body.querySelector('.fr-measure-usd rect[data-step="(between steps)"]').getAttribute('class')).toBe('fr-muted')
  })

  it('the toggle offers USD · tokens · AI time · machine time; each measure has its own bars', () => {
    const radios = [...host.querySelectorAll('.fr-toggle input[type="radio"]')]
    expect(radios.map((r) => r.value)).toEqual(['usd', 'tokens', 'ai', 'machine'])
    expect(radios[0].checked).toBe(true)
    const body = bodyOf('BCIN-6386')
    ;['usd', 'tokens', 'ai', 'machine'].forEach((m) => expect(body.querySelectorAll(`.fr-measure-${m} .fr-round`)).toHaveLength(4))
    expect(body.querySelector('.fr-measure-machine .fr-round').textContent).toContain('37 s')
    expect(body.querySelector('.fr-measure-tokens .fr-round').textContent).toContain('200')
  })

  it('a time bar per round: AI, then machine, then the owner, with reported minutes beside the gate clock', () => {
    const time = bodyOf('BCIN-6386').querySelector('.fr-time .fr-round')
    expect([...time.querySelectorAll('rect:not(.fv-track)')].map((r) => r.dataset.part)).toEqual(['ai', 'machine', 'owner'])
    expect(time.textContent).toContain('gate 1 min')
    expect(time.textContent).toContain('reported 1 min')
  })

  it('an unavailable round is a hatched bar reading "cost unavailable", never $0', () => {
    const round = bodyOf('BCIN-1140').querySelector('.fr-measure-usd .fr-round')
    expect(round.querySelector('svg.fr-bar-unavailable')).not.toBeNull()
    expect(round.textContent).toContain('cost unavailable')
    expect(round.textContent).not.toContain('$0.00')
  })

  it('a round with usd null but machine seconds: machine segments under machine time, hatched under the unknown measures', () => {
    const [plan] = featureRoundRows
    const bare = (name, group, machine) => ({ ...step(name, group, null, machine), tokens: null, ai_seconds: null })
    const r2 = { ...plan, id: 'task-metric:qa-test-plan:plan_round:BCIN-7000:r2', facts: { ...plan.facts, runId: 'BCIN-7000', roundId: 'BCIN-7000@plan-r2', jiraKey: 'BCIN-7000', costUsd: null, costSource: 'unavailable',
      steps: [bare('pbt', 'pbt', 28), bare('coverage', 'tla', 598)], context: { folder: 'BCIN-7000', unstamped_activity: 0 } } }
    const one = dom(featureRoundsSection(featureRounds([r2], { filter: {} })))
    const machine = one.querySelector('.fr-measure-machine .fr-round')
    expect(machine.querySelector('svg.fr-bar-unavailable')).toBeNull()
    expect([...machine.querySelectorAll('rect:not(.fv-track)')].map((r) => r.dataset.step)).toEqual(['pbt', 'coverage'])
    expect(machine.textContent).toContain('10 min')
    const hatched = (m) => one.querySelector(`.fr-measure-${m} .fr-round`)
    expect(hatched('usd').querySelector('svg.fr-bar-unavailable')).not.toBeNull()
    expect(hatched('usd').textContent).toContain('cost unavailable')
    expect(hatched('tokens').textContent).toContain('tokens not recorded')
    expect(hatched('ai').textContent).toContain('AI time not recorded')
    expect(hatched('ai').querySelector('svg.fr-bar-unavailable').getAttribute('aria-label')).toContain('AI time not recorded')
  })

  it('machine time not recorded (steps null) is hatched with its own label', () => {
    const machine = bodyOf('BCIN-1140').querySelector('.fr-measure-machine .fr-round')
    expect(machine.querySelector('svg.fr-bar-unavailable')).not.toBeNull()
    expect(machine.textContent).toContain('machine time not recorded')
  })

  it('agent work outside every stamped session shows a short note on its round', () => {
    const rounds = [...bodyOf('BCIN-6386').querySelectorAll('.fr-measure-usd .fr-round')]
    expect(rounds[2].textContent).toContain('3 unstamped')
    expect(rounds[0].textContent).not.toContain('unstamped')
  })

  it('every bar has an accessible name and the figure has a per-round step table fallback', () => {
    const svgs = [...host.querySelectorAll('svg')]
    expect(svgs.length).toBeGreaterThan(0)
    svgs.forEach((svg) => {
      expect(svg.getAttribute('role')).toBe('img')
      expect(svg.getAttribute('aria-label')).toBeTruthy()
    })
    const rows = [...host.querySelectorAll('details.fv-table tbody tr')].map((tr) => tr.cells[0].textContent)
    expect(rows).toContain('BCIN-6386 · plan r1 / skeleton → no decision: model-run')
    expect(rows).toContain('BCIN-1140 · plan r1 / skeleton → no decision: cost unavailable')
    expect(host.innerHTML).not.toMatch(/NaN|undefined|Infinity/)
  })
})

describe('Cost by feature → round: mounting and empty states', () => {
  it('missing block renders nothing; zero features renders a one-line empty state', () => {
    expect(featureRoundsSection(undefined)).toBe('')
    const empty = dom(featureRoundsSection({ features: [], all: { totals: {}, k: 0, n: 0 } }))
    expect(empty.querySelectorAll('p')).toHaveLength(1)
    expect(empty.querySelector('table')).toBeNull()
  })

  it('the New feature test tab shows it after the by-feature table', () => {
    const ledger = { rows: featureRoundRows, receipts: ['qa-test-plan', 'qa-test-run', 'taskmetrics', 'usage'].map((id) => receipt(id)) }
    const fn = apiResponse('/api/functions', new URLSearchParams(), ledger, '2026-11-30').body.functions.find((f) => f.id === 'new-feature-test')
    const html = functionPanel(fn, { features: { features: [], all: null } })
    expect(html).toContain('id="h-feature-rounds"')
    expect(html.indexOf('id="h-feature-rounds"')).toBeGreaterThan(html.indexOf('id="h-by-feature"'))
    expect(functionPanel({ ...fn, featureRounds: undefined }, {})).not.toContain('h-feature-rounds')
  })

  it('the description names the four skills it reads, explore included (X7b)', () => {
    expect(host.querySelector('#h-feature-rounds + p').textContent).toContain('qa-test-explore runs')
    expect(dom(featureRoundsSection({ features: [], all: { totals: {}, k: 0, n: 0 } })).textContent).toContain('No plan, run, explore or author round')
  })

  it('index.html links featureRounds.css', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../../../ui/index.html'), 'utf8')
    expect(html).toContain('<link rel="stylesheet" href="styles/featureRounds.css">')
  })
})
