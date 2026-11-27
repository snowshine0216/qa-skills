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

  it('the columns: key, folders, USD by skill, TLA+, PBT, AI, machine, owner, both gates and k of n priced', () => {
    const heads = [...host.querySelectorAll('table.fr-table thead th')].map((th) => th.textContent.replace(/[▲▼]/g, '').trim())
    expect(heads).toEqual(['Feature', 'Folders', 'USD', 'Plan USD', 'Run USD', 'TLA+ USD', 'PBT USD', 'AI time', 'Machine time', 'Owner minutes', 'Plan gate', 'Run gate', 'Priced'])
    const cells = [...bodyOf('BCIN-6386').querySelectorAll('tr.fr-row td')].map((td) => td.textContent.trim())
    expect(cells[0]).toContain('BCIN-6386-formal')
    expect(cells.slice(1, 6)).toEqual(['$22.25', '$11.25', '$11.00', '$1.25', '$1.50'])
    expect(cells.at(-1)).toBe('3 of 3 priced')
    expect(bodyOf('BCIN-1140').querySelector('tr.fr-row td:last-child').textContent.trim()).toBe('0 of 1 priced')
  })

  it('an unknown total reads "not recorded", never $0', () => {
    const cells = [...bodyOf('BCIN-1140').querySelectorAll('tr.fr-row td')].map((td) => td.textContent.trim())
    expect(cells[1]).toBe('not recorded')
    expect(cells[2]).toBe('not recorded')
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
    expect(labels).toEqual(['plan r1 / skeleton → no decision', 'run 20261126-0952', 'run 20261126-1200'])
    expect(usdBlock.querySelectorAll('.fr-round svg.fv-bar')).toHaveLength(3)
    expect(usdBlock.textContent).toContain('BCIN-6386-formal · qa-test-plan 0.2.0')
    expect(usdBlock.querySelectorAll('.fr-round')[0].querySelectorAll('svg rect:not(.fv-track)')).toHaveLength(2)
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
    ;['usd', 'tokens', 'ai', 'machine'].forEach((m) => expect(body.querySelectorAll(`.fr-measure-${m} .fr-round`)).toHaveLength(3))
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

  it('index.html links featureRounds.css', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../../../ui/index.html'), 'utf8')
    expect(html).toContain('<link rel="stylesheet" href="styles/featureRounds.css">')
  })
})
