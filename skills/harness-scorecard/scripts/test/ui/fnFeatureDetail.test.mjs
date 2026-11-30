// @vitest-environment jsdom
// New feature test → one By feature table (SPEC-nft-tab-layout L4). The by-feature table (/api/features) takes the
// rounds (/api/functions featureRounds): a row whose feature has rounds gets a radio in its key cell that shows a
// detail row right under it (a facts line, the round bars and a time bar per round); a rounds feature with no
// by-feature row is appended. The Measure toggle and legend sit above the table, the round-step fallback below.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { featureRounds } from '../../lib/ui/featureRounds.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { featureSection } from '../../../ui/js/render/fnFeatures.js'
import { withRounds } from '../../../ui/js/render/fnFeatureDetail.js'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { featureRoundRows } from './featureRoundsFixtures.mjs'

const step = (name, group, usd, machine = null) => ({ name, group, phase: null, status: 'ok', llm_cost_usd: usd, tokens: 100, ai_seconds: 10, wall_seconds: 10, machine_seconds: machine })
// A test run with lane, PBT and gate steps, and agent work outside every stamped session; and a run with no feature key.
const [, run] = featureRoundRows
const laneRun = { ...run, id: 'task-metric:qa-test-run:test_run:20261126-1200', facts: { ...run.facts, runId: '20261126-1200', roundId: 'BCIN-6386@run-20261126-1200', costUsd: 7,
  steps: [step('coordinator', 'agent', 1), step('lane-1', 'lane', 2), step('lane-2', 'lane', 2), step('pbt', 'pbt', 1.5, 90), step('owner-wait', 'gate', 0), step('(between steps)', 'unrecorded', 0.5)],
  context: { jira_key: 'BCIN-6386', unstamped_activity: 3 } } }
const noKey = { ...run, id: 'task-metric:qa-test-run:test_run:20261126-1300', facts: { ...run.facts, runId: '20261126-1300', roundId: null, jiraKey: null, costUsd: 2, context: { unstamped_activity: 0 } } }
// By-feature rows: BCIN-6386 (it has rounds) and BCIN-9999 (no rounds). BCIN-1140 and the no-feature group have rounds only.
const source = { kind: 't', ref: 't', hash: null, readAt: '2026-11-16T00:00:00Z' }
const planRow = (key) => ({ id: `plan-scenario:${key}:plan`, lane: 'plan-scenario', date: '2026-11-20', project: 'BCIN', view: null, job: null, model: null, source,
  facts: { kind: 'plan', status: 'approved', key }, corrections: [], verdictOverride: null })
const ledger = (extra = []) => ({
  rows: [...featureRoundRows, laneRun, noKey, planRow('BCIN-6386'), planRow('BCIN-9999'), ...extra],
  receipts: ['qa-test-plan', 'qa-test-run', 'taskmetrics', 'usage', 'jira'].map((id) => receipt(id)),
})
const bodyOf = (path, l = ledger()) => apiResponse(path, new URLSearchParams(), l, '2026-11-30').body
const features = bodyOf('/api/features')
const block = featureRounds(ledger().rows, { filter: {} })

const dom = (html) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}
const host = dom(featureSection(features, {}, block))
const tableRows = (h = host) => [...h.querySelectorAll('table.feature-table tbody > tr')]
const keyOf = (tr) => tr.querySelector('th').firstChild.textContent.trim() || tr.querySelector('.fr-key')?.textContent.trim()
const rowOf = (key, h = host) => tableRows(h).find((tr) => !tr.classList.contains('fr-detail') && keyOf(tr) === key)
const detailOf = (key, h = host) => {
  const id = rowOf(key, h).querySelector('input.fr-pick').getAttribute('aria-controls')
  return h.querySelector(`#${id}`)
}
const textOf = (el) => el.textContent.replace(/\s+/g, ' ').trim()

describe('By feature: one table with the rounds', () => {
  it('the tab has one "By feature" section and no "Cost by feature → round" section or sort id', () => {
    const fn = bodyOf('/api/functions').functions.find((f) => f.id === 'new-feature-test')
    const html = functionPanel(fn, { features })
    expect(html.match(/>By feature<\/h2>/g)).toHaveLength(1)
    expect(html).not.toContain('Cost by feature → round')
    expect(html).not.toContain('h-feature-rounds')
    expect(html).not.toContain('data-sort-table="feature-rounds"')
    expect(html).toContain('class="fr-pick"')
  })

  it('a matched row has a radio in its key cell; its detail row sits right under it, across all columns', () => {
    const row = rowOf('BCIN-6386')
    const pick = row.querySelector('th input.fr-pick')
    expect(pick.type).toBe('radio')
    expect(pick.getAttribute('aria-label')).toContain('BCIN-6386')
    expect(row.querySelector('th [data-filter-value="BCIN-6386"]')).not.toBeNull()
    const detail = row.nextElementSibling
    expect(detail.classList.contains('fr-detail')).toBe(true)
    expect(detail.id).toBe(pick.getAttribute('aria-controls'))
    expect(Number(detail.querySelector('td').getAttribute('colspan'))).toBe(host.querySelectorAll('table.feature-table thead th').length)
  })

  it('a by-feature row with no rounds keeps its plain key cell and no detail row', () => {
    const row = rowOf('BCIN-9999')
    expect(row.querySelector('input.fr-pick')).toBeNull()
    expect(row.nextElementSibling?.classList.contains('fr-detail') ?? false).toBe(false)
  })

  it('the facts line has the rounds-only columns: plan folders, Explore, TLA+ and PBT USD, machine time, owner minutes, gates, k of n priced', () => {
    expect(textOf(detailOf('BCIN-6386').querySelector('.fr-facts'))).toBe(
      'Plan folders BCIN-6386-formal · Explore USD $2.50 · TLA+ USD $1.25 · PBT USD $1.50 · Machine time 58 min · Owner minutes 4 min · Plan gate 1 min · Run gate not recorded · 4 of 4 priced')
  })

  it('unknown reads "not recorded", never $0; no plan folder reads —', () => {
    const facts = textOf(detailOf('BCIN-1140').querySelector('.fr-facts'))
    expect(facts).toContain('TLA+ USD not recorded · PBT USD not recorded · Machine time not recorded')
    expect(facts).toContain('0 of 1 priced')
    expect(textOf(detailOf('No feature').querySelector('.fr-facts'))).toContain('Plan folders —')
  })

  it('a partly priced USD keeps "$X+ (k of n priced)"', () => {
    const [, , explore] = featureRoundRows
    const unpriced = { ...explore, id: 'task-metric:qa-test-explore:explore_run:20261128-090000', facts: { ...explore.facts, runId: '20261128-090000', roundId: 'BCIN-6386@explore-20261128-090000', costUsd: null, costSource: 'unavailable', steps: null } }
    const l = ledger([unpriced])
    const partial = dom(featureSection(bodyOf('/api/features', l), {}, featureRounds(l.rows, { filter: {} })))
    const facts = textOf(detailOf('BCIN-6386', partial).querySelector('.fr-facts'))
    expect(facts).toContain('Explore USD $2.50+ (1 of 2 priced)')
    expect(facts).toContain('TLA+ USD not recorded')
  })

  it('a rounds feature with no by-feature row is appended with its key, — in the other cells, and its rounds', () => {
    const keys = tableRows().filter((tr) => !tr.classList.contains('fr-detail')).map(keyOf)
    expect(keys).toEqual(['BCIN-6386', 'BCIN-9999', 'BCIN-1140', 'No feature'])
    const cells = [...rowOf('BCIN-1140').querySelectorAll('td')].map(textOf)
    expect(cells.length).toBe(host.querySelectorAll('table.feature-table thead th').length - 1)
    expect(new Set(cells)).toEqual(new Set(['—']))
    expect(detailOf('BCIN-1140').querySelectorAll('.fr-measure-usd .fr-round')).toHaveLength(1)
  })

  it('the no-feature group (key null) is appended as "No feature", with no "Filter to this"', () => {
    const row = rowOf('No feature')
    expect(row.classList.contains('no-key')).toBe(true)
    expect(row.querySelector('[data-filter-value]')).toBeNull()
    expect(detailOf('No feature').querySelector('h4').textContent).toContain('No feature')
  })

  it('the no-feature rounds join the by-feature "(no feature key)" row instead of adding a second no-feature row', () => {
    const rows = withRounds([{ key: 'BCIN-1' }, { key: '(no feature key)' }], { features: [{ key: null, n: 1, rounds: [] }, { key: 'BCIN-1', n: 2, rounds: [] }] })
    expect(rows.map((r) => r.key)).toEqual(['BCIN-1', '(no feature key)'])
    expect(rows[1].rounds).toMatchObject({ key: null, index: 0 })
    expect(rows[1].roundsOnly).toBeUndefined()
  })

  it('a header sort keeps each detail right under its row', () => {
    const sorted = dom(featureSection(features, { sorts: { features: { column: 'key', dir: 'desc' } } }, block))
    const trs = tableRows(sorted)
    const order = trs.filter((tr) => !tr.classList.contains('fr-detail')).map(keyOf)
    expect(order).toEqual(['BCIN-9999', 'BCIN-6386', 'BCIN-1140', 'No feature'])
    trs.filter((tr) => tr.classList.contains('fr-detail')).forEach((detail) => {
      expect(detail.previousElementSibling.querySelector('input.fr-pick').getAttribute('aria-controls')).toBe(detail.id)
    })
  })

  it.each(['asc', 'desc'])('the appended "No feature" row stays last under a key sort %s, its detail right under it', (dir) => {
    const sorted = dom(featureSection(features, { sorts: { features: { column: 'key', dir } } }, block))
    const trs = tableRows(sorted)
    const order = trs.filter((tr) => !tr.classList.contains('fr-detail')).map(keyOf)
    expect(order.at(-1)).toBe('No feature')
    expect(trs.at(-1).classList.contains('fr-detail')).toBe(true)
    expect(trs.at(-2)).toBe(rowOf('No feature', sorted))
  })

  it('the appended "No feature" row stays last under every other column sort too', () => {
    const columns = [...host.querySelectorAll('table.feature-table thead [data-sort-column]')].map((b) => b.dataset.sortColumn)
    const lastKeys = columns.flatMap((column) => ['asc', 'desc'].map((dir) => {
      const rows = tableRows(dom(featureSection(features, { sorts: { features: { column, dir } } }, block)))
      return keyOf(rows.filter((tr) => !tr.classList.contains('fr-detail')).at(-1))
    }))
    expect(new Set(lastKeys)).toEqual(new Set(['No feature']))
  })

  it('a saved URL with the old feature-rounds sort is ignored', () => {
    expect(featureSection(features, { sorts: { 'feature-rounds': { column: 'usd', dir: 'asc' } } }, block)).toBe(featureSection(features, {}, block))
  })

  it('the Measure toggle and the legend sit above the table, the round-step fallback below it, once each', () => {
    const section = host.querySelector('section')
    const toggles = section.querySelectorAll('.fr-toggle')
    const fallbacks = section.querySelectorAll('details.fv-table')
    expect(toggles).toHaveLength(1)
    expect(section.querySelectorAll('.fv-legend')).toHaveLength(1)
    expect(fallbacks).toHaveLength(1)
    const table = section.querySelector('table.feature-table')
    const follows = (a, b) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(follows(toggles[0], table)).toBe(true)
    expect(follows(table, fallbacks[0])).toBe(true)
    expect(table.querySelector('.fr-toggle, details.fv-table')).toBeNull()
  })

  it('the All features footer row stays; no rounds means no toggle, legend or radio', () => {
    expect(host.querySelector('table.feature-table tfoot')).not.toBeNull()
    const plain = dom(featureSection(features, {}, undefined))
    expect(plain.querySelector('.fr-toggle, .fv-legend, input.fr-pick, details.fv-table')).toBeNull()
    expect(plain.querySelector('section').classList.contains('fr-section')).toBe(false)
  })

  it('features not loaded yet → no By feature section, even with rounds', () => {
    const fn = bodyOf('/api/functions').functions.find((f) => f.id === 'new-feature-test')
    expect(functionPanel(fn, {})).not.toContain('h-by-feature')
  })
})

describe('By feature: the round bars of a chosen row', () => {
  it('expands into one stacked bar per round, per measure, labelled with round, folder and skill version', () => {
    const usdBlock = detailOf('BCIN-6386').querySelector('.fr-measure-usd')
    const labels = [...usdBlock.querySelectorAll('.fr-round .fv-label')].map((l) => l.textContent)
    expect(labels).toEqual(['plan r1 / skeleton → no decision', 'run 20261126-0952', 'run 20261126-1200', 'explore 20261127-101500'])
    expect(usdBlock.querySelectorAll('.fr-round svg.fv-bar')).toHaveLength(4)
    expect(usdBlock.textContent).toContain('BCIN-6386-formal · qa-test-plan 0.2.0')
    expect(usdBlock.querySelectorAll('.fr-round')[0].querySelectorAll('svg rect:not(.fv-track)')).toHaveLength(2)
  })

  it('a run or explore round names its run id in the label only; its value text keeps the skill version', () => {
    const values = [...detailOf('BCIN-6386').querySelectorAll('.fr-measure-usd .fr-round .fv-value')].map((v) => v.textContent)
    expect(values[1]).toContain('qa-test-run 0.2.0')
    expect(values[1]).not.toContain('20261126-0952')
    expect(values[3]).toContain('qa-test-explore 0.2.0')
    expect(values[3]).not.toContain('20261127-101500')
  })

  it('TLA+ steps carry the fv-model class, PBT its own, machine steps the machine colour, lanes alternate, gate and unrecorded are muted', () => {
    const detail = detailOf('BCIN-6386')
    const cls = (m, name) => detail.querySelector(`.fr-measure-${m} rect[data-step="${name}"]`).getAttribute('class')
    expect(cls('usd', 'model-run')).toMatch(/^fv-model-\d$/)
    expect(cls('usd', 'lane-1')).not.toBe(cls('usd', 'lane-2'))
    expect(cls('usd', 'pbt')).toBe('fr-pbt')
    expect(cls('usd', '(between steps)')).toBe('fr-muted')
    expect(cls('machine', 'bombadil')).toBe('fr-machine')
    expect(host.querySelector('.fv-legend').textContent).toContain('machine time and machine steps (Bombadil)')
  })

  it('the toggle offers USD · tokens · AI time · machine time; each measure has its own bars', () => {
    const radios = [...host.querySelectorAll('.fr-toggle input[type="radio"]')]
    expect(radios.map((r) => r.value)).toEqual(['usd', 'tokens', 'ai', 'machine'])
    expect(radios[0].checked).toBe(true)
    const detail = detailOf('BCIN-6386')
    ;['usd', 'tokens', 'ai', 'machine'].forEach((m) => expect(detail.querySelectorAll(`.fr-measure-${m} .fr-round`)).toHaveLength(4))
    expect(detail.querySelector('.fr-measure-machine .fr-round').textContent).toContain('37 s')
  })

  it('a time bar per round: AI, then machine, then the owner, with reported minutes beside the gate clock', () => {
    const time = detailOf('BCIN-6386').querySelector('.fr-time .fr-round')
    expect([...time.querySelectorAll('rect:not(.fv-track)')].map((r) => r.dataset.part)).toEqual(['ai', 'machine', 'owner'])
    expect(time.textContent).toContain('gate 1 min')
    expect(time.textContent).toContain('reported 1 min')
  })

  it('an unavailable round is a hatched bar reading "cost unavailable", never $0; unknown machine time has its own label', () => {
    const detail = detailOf('BCIN-1140')
    const round = detail.querySelector('.fr-measure-usd .fr-round')
    expect(round.querySelector('svg.fr-bar-unavailable')).not.toBeNull()
    expect(round.textContent).toContain('cost unavailable')
    expect(round.textContent).not.toContain('$0.00')
    expect(detail.querySelector('.fr-measure-machine .fr-round').textContent).toContain('machine time not recorded')
  })

  it('agent work outside every stamped session shows a short note on its round', () => {
    const rounds = [...detailOf('BCIN-6386').querySelectorAll('.fr-measure-usd .fr-round')]
    expect(rounds[2].textContent).toContain('3 unstamped')
    expect(rounds[0].textContent).not.toContain('unstamped')
  })

  it('every bar has an accessible name and the fallback lists every round\'s steps', () => {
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

describe('By feature: styles', () => {
  const css = readFileSync(resolve(import.meta.dirname, '../../../ui/styles/featureRounds.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

  it('a chosen row shows the detail row right after it (per-row sibling selectors, no tbody groups)', () => {
    expect(css).toMatch(/tr\.fr-row:has\(\.fr-pick:checked\)\s*\+\s*tr\.fr-detail\s*\{[^}]*display:\s*table-row/)
    expect(css).not.toContain('.fr-feature')
  })

  it('the detail content stays inside the scroll viewport on narrow screens (sticky wrapper)', () => {
    const cell = detailOf('BCIN-6386').querySelector('td')
    expect(cell.children).toHaveLength(1)
    expect(cell.firstElementChild.classList.contains('fr-detail-inner')).toBe(true)
    const rule = css.match(/\.fr-detail-inner\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/position:\s*sticky/)
    expect(rule).toMatch(/left:\s*0/)
    expect(rule).toMatch(/max-width:[^;]*100vw/)
    expect(css).toMatch(/\.fr-section \.table-scroll\s*\{[^}]*container-type:\s*inline-size/)
  })

  it('index.html links featureRounds.css', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../../../ui/index.html'), 'utf8')
    expect(html).toContain('<link rel="stylesheet" href="styles/featureRounds.css">')
  })
})

describe('By feature rounds: every round and step names its model and thinking effort (owner, 2026-11-30)', () => {
  const [plan] = featureRoundRows
  const attempt = (n, model, effort) => ({ n, kind: 'session', outcome: 'stopped', model, elapsed_seconds: 60, llm_cost_usd: 1, ...(effort ? { thinking_effort: effort } : {}) })
  const named = { ...plan, facts: { ...plan.facts, attempts: [attempt(1, 'claude-opus-5-5', 'high'), attempt(2, 'gpt-6.2-sol', 'medium')],
    steps: plan.facts.steps.map((s) => ({ ...s, model: 'claude-opus-5-5', effort: 'high' })) } }
  const l = { ...ledger(), rows: [named, ...ledger().rows.filter((r) => r.id !== plan.id)] }
  const h = dom(featureSection(bodyOf('/api/features', l), {}, featureRounds(l.rows, { filter: {} })))

  it('the time line of a round names the models and efforts of its attempts', () => {
    const times = [...detailOf('BCIN-6386', h).querySelectorAll('.fr-measure-time .fr-round, .fr-time .fr-round')].map(textOf)
    expect(times.find((t) => t.includes('plan r1'))).toContain('claude-opus-5-5, gpt-6.2-sol · high, medium')
  })

  it('a round whose attempts carry no model reads model not recorded', () => {
    const times = [...detailOf('BCIN-1140', h).querySelectorAll('.fr-round')].map(textOf)
    expect(times.some((t) => t.includes('model not recorded'))).toBe(true)
  })

  it('the step table has a Model · effort column', () => {
    const table = h.querySelector('details.fv-table table')
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toContain('Model · effort')
    const row = [...table.querySelectorAll('tbody tr')].find((tr) => tr.querySelector('th').textContent.includes('plan r1') && tr.querySelector('th').textContent.includes('sources'))
    expect(textOf(row)).toContain('claude-opus-5-5 · high')
  })
})
