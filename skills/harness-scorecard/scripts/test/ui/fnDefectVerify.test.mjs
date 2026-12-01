// @vitest-environment jsdom
// Defect verify → Cost by defect → run → stage (SPEC-verify-metrics verify-view UI). Pure HTML from the
// /api/functions defectVerify block: a defect table with a Batch overhead row last, a defect that expands into its
// runs and each run's stage bars (USD · tokens · AI time · wall time) and stage table, the across-defects stage
// table and the inclusion nextAction mix.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { defectVerify } from '../../lib/ui/defectVerify.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { defectVerifySection } from '../../../ui/js/render/fnDefectVerify.js'
import { factText } from '../../../ui/js/render/fnDefectVerifyFacts.js'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { defectVerifyRows } from './defectVerifyFixtures.mjs'

const AS_OF = '2026-11-30'
const block = defectVerify(defectVerifyRows, { filter: {}, asOf: AS_OF })

const dom = (html) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host
}
const host = dom(defectVerifySection(block))
const bodies = () => [...host.querySelectorAll('table.dv-table > tbody')]
const bodyOf = (key) => bodies().find((b) => b.dataset.defect === key)
const rowCells = (body) => [...body.querySelectorAll('tr.dv-row td')].map((td) => td.textContent.trim())
const runRows = (key) => [...bodyOf(key).querySelectorAll('table.dv-runs tbody tr')]
const runBlocks = (key, measure) => [...bodyOf(key).querySelectorAll(`.dv-measure-${measure} .dv-run`)]

describe('Defect verify drilldown: the defect table', () => {
  it('one row per defect in the API order, then one Batch overhead row last', () => {
    const heads = bodies().map((b) => b.querySelector('tr.dv-row th').textContent.trim())
    expect(heads).toEqual(['BCIN-3', 'BCIN-1', 'BCIN-2', 'BCIN-4', 'Batch overhead'])
    expect(bodies().at(-1).classList.contains('dv-batch')).toBe(true)
  })

  it('the columns: key, latest verdict, last verified, Jira settle, runs, USD, AI time, owner minutes, build inclusion and next step', () => {
    const heads = [...host.querySelectorAll('table.dv-table > thead th')].map((th) => th.textContent.trim())
    expect(heads).toEqual(['Defect', 'Latest verdict', 'Last verified', 'Jira settle', 'Runs', 'USD', 'AI time', 'Owner minutes', 'Build inclusion', 'Next step'])
    expect(rowCells(bodyOf('BCIN-1'))).toEqual(['Fixed', '2026-11-25 09:00', 'Holding · 30-day window open', '2', '$0.38', '5 min', '4 min', 'VERIFY', 'none'])
  })

  it('unknown reads "not recorded" and an unsettled defect "not settled", never 0', () => {
    const pilot = rowCells(bodyOf('BCIN-3'))
    expect(pilot[2]).toBe('not settled')
    expect(pilot[5]).toBe('not recorded')
    expect(pilot[7]).toBe('not recorded')
    expect(rowCells(bodyOf('BCIN-4'))[4]).toBe('not recorded')
  })

  it('the Batch overhead row carries the batch records only; defect totals are not spread', () => {
    const cells = rowCells(bodies().at(-1))
    expect(cells[3]).toBe('2')
    expect(cells[4]).toBe('$0.04')
    expect(rowCells(bodyOf('BCIN-1'))[4]).toBe('$0.38')
    const batchRuns = [...bodies().at(-1).querySelectorAll('table.dv-batch-runs tbody tr')].map((tr) => tr.cells[0].textContent.trim())
    expect(batchRuns).toEqual(['pilot-20261126T0100Z', '20261125T0100Z-claude'])
  })
})

describe('Defect verify drilldown: a defect expands to its runs and stages', () => {
  it('each defect row has a checkbox that controls its detail row', () => {
    const pick = bodyOf('BCIN-1').querySelector('input.dv-pick')
    expect(pick.type).toBe('checkbox')
    expect(pick.getAttribute('aria-label')).toContain('BCIN-1')
    expect(bodyOf('BCIN-1').querySelector(`#${pick.getAttribute('aria-controls')}`).classList.contains('dv-detail')).toBe(true)
  })

  it('the detail content sits in a sticky wrapper sized to the scroll viewport, and stacks each run at 720px', () => {
    ;['BCIN-1', 'Batch overhead'].forEach((key) => {
      const body = key === 'BCIN-1' ? bodyOf(key) : bodies().at(-1)
      const cell = body.querySelector('tr.dv-detail > td')
      expect(cell.children).toHaveLength(1)
      expect(cell.firstElementChild.classList.contains('dv-detail-inner')).toBe(true)
    })
    const css = readFileSync(resolve(import.meta.dirname, '../../../ui/styles/defectVerify.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    const rule = css.match(/\.dv-detail-inner\s*\{([^}]*)\}/)?.[1] ?? ''
    expect(rule).toMatch(/position:\s*sticky/)
    expect(rule).toMatch(/left:\s*0/)
    expect(rule).toMatch(/width:[^;]*100cqi/)
    expect(rule).toMatch(/max-width:[^;]*100vw/)
    expect(css).toMatch(/\.dv-section[^{,]*\.table-scroll\s*\{[^}]*container-type:\s*inline-size/)
    const narrow = css.slice(css.indexOf('@media (max-width: 720px)'))
    expect(narrow).toMatch(/\.dv-run \.fv-row\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);/)
  })

  it('numeric column headers carry the num class, like their values, in every table of the section', () => {
    const numHeads = (sel) => [...host.querySelectorAll(`${sel} > thead th.num`)].map((th) => th.textContent.trim())
    expect(numHeads('table.dv-table')).toEqual(['Runs', 'USD', 'AI time', 'Owner minutes'])
    expect(numHeads('table.dv-summary')).toEqual(['Mean USD', 'Mean AI time', 'Mean wall time', 'Failed', 'Skipped', 'n'])
    expect(numHeads('table.dv-runs').slice(0, 3)).toEqual(['USD', 'AI time', 'Owner minutes'])
    expect(numHeads('table.dv-stages').slice(0, 4)).toEqual(['USD', 'Tokens', 'AI time', 'Wall time'])
    expect(numHeads('table.dv-batch-runs')).toEqual(['USD', 'AI time', 'Owner minutes', 'Batch size'])
  })

  it('the runs table: date, run, mode, verdict, cost source, USD, AI time, owner minutes and trace', () => {
    const rows = runRows('BCIN-1').map((tr) => [...tr.cells].map((c) => c.textContent.trim()))
    expect(rows[0]).toEqual(['2026-11-25', '20261125T0100Z-claude', 'batch', 'FIXED', 'transcript', '$0.19', '2 min', '2 min', 'complete'])
    expect(rows[1].slice(0, 3)).toEqual(['2026-11-24', '20261124T0100Z-claude', 'single'])
    expect(runRows('BCIN-3')[0].cells[2].textContent).toBe('pilot')
    expect(runRows('BCIN-3')[0].cells[8].textContent).toBe('not recorded')
  })

  it('one stacked bar per run, one segment per stage, coloured by owner phase; the between-steps gap is muted', () => {
    const runs = runBlocks('BCIN-1', 'usd')
    expect(runs).toHaveLength(2)
    const stages = [...runs[0].querySelectorAll('rect:not(.fv-track)')]
    expect(stages.map((r) => r.dataset.phase)).toEqual(['Jira read', 'Build inclusion', 'Case plan', 'Case verify', 'Verdict', 'Comment post', 'Apply', '(between steps)'])
    expect(runs[0].querySelector('rect[data-stage="read-ticket"]').getAttribute('class')).toContain('dv-phase-1')
    expect(runs[0].querySelector('rect[data-stage="apply"]').getAttribute('class')).toContain('dv-phase-7')
    expect(runs[0].querySelector('rect[data-stage="(between steps)"]').getAttribute('class')).toContain('fr-muted')
  })

  it('the stage table lists each stage with status, cost, time and facts as short text', () => {
    const table = bodyOf('BCIN-1').querySelectorAll('table.dv-stages')[0]
    const rows = [...table.querySelectorAll('tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent.trim()))
    const inclusion = rows.find((r) => r[1] === 'build-inclusion')
    expect(inclusion).toEqual(['Build inclusion', 'build-inclusion', 'ok', '$0.01', '3.0k', '4 s', '1 min', 'claude-opus-5-5', 'VERIFY, 1 check, build build-7']) // a spending step names the session model (owner, 2026-11-30)
    expect(rows.find((r) => r[1] === '(between steps)')[0]).toBe('(between steps)')
  })

  it('the stage table names each stage\'s model and thinking effort; "not recorded" when the record has neither', () => {
    const heads = [...host.querySelector('table.dv-stages').querySelectorAll('thead th')].map((th) => th.textContent.trim())
    expect(heads).toEqual(['Phase', 'Stage', 'Status', 'USD', 'Tokens', 'AI time', 'Wall time', 'Model · effort', 'Facts'])
    const [, runA] = bodyOf('BCIN-1').querySelectorAll('table.dv-stages')
    const cell = (name) => [...runA.querySelectorAll('tbody tr')].find((tr) => tr.cells[1].textContent === name).cells[7].textContent.trim()
    expect(cell('read-ticket')).toBe('claude-opus-5-5 · high')
    expect(cell('approve-cases')).toBe('claude-opus-5-5 · high')
    expect(cell('verdict')).toBe('claude-opus-5-5 · medium')
    expect(runBlocks('BCIN-1', 'usd')[1].querySelector('svg').getAttribute('aria-label')).toContain('Jira read (read-ticket, ok): $0.01 · claude-opus-5-5 · high')
    expect(runBlocks('BCIN-1', 'usd')[0].querySelector('svg').getAttribute('aria-label')).not.toContain('claude-opus-5-5 ·')
  })

  it('the model · effort cell stays on one line (the stage table scrolls sideways in its .table-scroll on mobile)', () => {
    const css = readFileSync(resolve(import.meta.dirname, '../../../ui/styles/defectVerify.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).toMatch(/\.dv-stages\s+\.dv-model\s*\{[^}]*white-space:\s*nowrap/)
    expect(host.querySelector('table.dv-stages td.dv-model')).not.toBeNull()
  })

  it('a failed or skipped stage shows its status as text in the table and in the bar label', () => {
    const [latest] = bodyOf('BCIN-1').querySelectorAll('table.dv-stages')
    const status = (name) => [...latest.querySelectorAll('tbody tr')].find((tr) => tr.cells[1].textContent === name).cells[2].textContent
    expect(status('browser-confirm')).toBe('failed')
    expect(status('comment')).toBe('skipped')
    expect(runBlocks('BCIN-1', 'usd')[0].querySelector('svg').getAttribute('aria-label')).toContain('Case verify (browser-confirm, failed)')
  })

  it('the toggle offers USD · tokens · AI time · wall time; each measure has its own bars and totals', () => {
    const radios = [...host.querySelectorAll('.dv-toggle input[type="radio"]')]
    expect(radios.map((r) => r.value)).toEqual(['usd', 'tokens', 'ai', 'wall'])
    expect(radios[0].checked).toBe(true)
    ;['usd', 'tokens', 'ai', 'wall'].forEach((m) => expect(runBlocks('BCIN-1', m)).toHaveLength(2))
    expect(runBlocks('BCIN-1', 'usd')[0].textContent).toContain('$0.19')
    expect(runBlocks('BCIN-1', 'tokens')[0].textContent).toContain('48.0k tokens')
    expect(runBlocks('BCIN-1', 'ai')[0].textContent).toContain('2 min')
    expect(runBlocks('BCIN-1', 'wall')[0].textContent).toContain('14 min')
  })

  it('a run with no cost is a hatched bar reading "cost unavailable", never $0', () => {
    const run = runBlocks('BCIN-4', 'usd')[0]
    expect(run.querySelector('svg.fr-bar-unavailable')).not.toBeNull()
    expect(run.textContent).toContain('cost unavailable')
    expect(bodyOf('BCIN-4').textContent).not.toContain('$0.00')
  })

  it('a run with no cost still lists its stages: status and wall time, the cost cells read "cost unavailable"', () => {
    const rows = [...bodyOf('BCIN-4').querySelectorAll('table.dv-stages tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent.trim()))
    expect(rows.length).toBeGreaterThan(0)
    const read = rows.find((r) => r[1] === 'read-ticket')
    expect(read.slice(0, 4)).toEqual(['Jira read', 'read-ticket', 'ok', 'cost unavailable'])
    expect(read[6]).toBe('1 min')
    expect(read[7]).toBe('not recorded')
  })

  it('a run with no cost draws its wall-time bar by stage; the cost measures stay hatched', () => {
    const wall = runBlocks('BCIN-4', 'wall')[0]
    expect(wall.querySelector('svg.fr-bar-unavailable')).toBeNull()
    expect(wall.querySelector('rect[data-stage="read-ticket"]')).not.toBeNull()
    ;['usd', 'tokens', 'ai'].forEach((m) => expect(runBlocks('BCIN-4', m)[0].querySelector('svg.fr-bar-unavailable')).not.toBeNull())
  })

  it('a priced run with no stages reads "stages not recorded"', () => {
    expect(bodyOf('BCIN-3').querySelector('.dv-stages-none').textContent).toContain('stages not recorded')
  })
})

describe('Defect verify drilldown: across defects', () => {
  it('the stage summary table: mean cost, AI time, wall time, failed and skipped rate and n per phase', () => {
    const rows = [...host.querySelectorAll('table.dv-summary tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent.trim()))
    expect(rows.map((r) => r[0])).toEqual(['Jira read', 'Build inclusion', 'Case plan', 'Case verify', 'Verdict', 'Comment post', 'Apply', '(between steps)'])
    const rate = (r) => `${Math.round(r * 100)}%`
    const verify = block.stageSummary.find((s) => s.phase === 'Case verify')
    const comment = block.stageSummary.find((s) => s.phase === 'Comment post')
    expect(verify.failedRate).toBeGreaterThan(0)
    expect(rows[3]).toEqual(['Case verify', '$0.08', '2 min', '6 min', rate(verify.failedRate), '0%', String(verify.n)])
    expect(rows[5][5]).toBe(rate(comment.skippedRate))
    expect(rows[7][3]).toBe('not recorded')
  })

  it('the inclusion nextAction mix is a small inline list', () => {
    const items = [...host.querySelectorAll('ul.dv-mix li')].map((li) => li.textContent.trim())
    expect(items).toEqual(['VERIFY 2', 'AWAIT_ENV_UPGRADE 1'])
  })

  it('every bar has an accessible name and nothing reads NaN or undefined', () => {
    const svgs = [...host.querySelectorAll('svg')]
    expect(svgs.length).toBeGreaterThan(0)
    svgs.forEach((svg) => {
      expect(svg.getAttribute('role')).toBe('img')
      expect(svg.getAttribute('aria-label')).toBeTruthy()
    })
    expect(host.innerHTML).not.toMatch(/NaN|undefined|Infinity/)
  })
})

describe('Defect verify drilldown: facts text', () => {
  it('turns a stage\'s facts into a short phrase; null facts are left out', () => {
    expect(factText({ inclusion_next_action: 'VERIFY', inclusion_checks: 2, inclusion_build: null })).toBe('VERIFY, 2 checks')
    expect(factText({ cases_passed: 2, cases_failed: 1, cases_blocked: 0, screenshots: null })).toBe('2 passed, 1 failed, 0 blocked')
    expect(factText({ comment_posted: 1, comment_id: '9001' })).toBe('comment posted, id 9001')
    expect(factText({})).toBe('')
  })
})

describe('Defect verify drilldown: empty state and mounting', () => {
  it('a missing block or one with no defects renders a one-line empty state', () => {
    ;[undefined, { defects: [], batchOverhead: { usd: null, aiSeconds: null, runs: [] }, stageSummary: [], nextActionMix: {} }].forEach((b) => {
      const empty = dom(defectVerifySection(b))
      expect(empty.querySelector('h2').textContent).toContain('Cost by defect')
      expect(empty.querySelectorAll('p.empty')).toHaveLength(1)
      expect(empty.querySelector('table')).toBeNull()
    })
  })

  // SPEC defect-verify-auto-mode C4, C8: it is "Tickets behind this" in the cost block, before the AI-verified defects.
  it('the Defect verify tab shows it inside the cost block, before the AI-verified defects list', () => {
    const ledger = { rows: defectVerifyRows, receipts: ['taskmetrics', 'verify', 'usage'].map((id) => receipt(id)) }
    const fn = apiResponse('/api/functions', new URLSearchParams(), ledger, AS_OF).body.functions.find((f) => f.id === 'defect-verify')
    const html = functionPanel(fn, { verified: { defects: [] } })
    expect(html).toContain('id="h-defect-drilldown"')
    expect(html.indexOf('id="h-defect-drilldown"')).toBeGreaterThan(html.indexOf('Tickets behind this'))
    expect(html.indexOf('id="h-defect-drilldown"')).toBeLessThan(html.indexOf('id="h-defect-verified"'))
  })

  it('index.html links defectVerify.css', () => {
    const html = readFileSync(resolve(import.meta.dirname, '../../../ui/index.html'), 'utf8')
    expect(html).toContain('<link rel="stylesheet" href="styles/defectVerify.css">')
  })
})
