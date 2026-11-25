// @vitest-environment jsdom
// The coverage heatmap (SPEC formal-integration S3): rows = From states, columns = steps, one square per arrow
// coloured by which plan tests it, a freeze / final switch for the old plan, row and column totals, summary tiles,
// an accessible name and a <table> fallback; unknown reads "not recorded".
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { heatmapOf } from '../../lib/ui/formalArrows.mjs'
import { formalHeatmapVisual } from '../../../ui/js/render/formalHeatmap.js'
import { formalLedger } from './formalLedger.mjs'

const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger(), '2026-11-30').body
const formal = body.functions.find((f) => f.id === 'formal-verification').formal
const dom = (html) => Object.assign(document.createElement('div'), { innerHTML: html })
const host = dom(formalHeatmapVisual(formal))
const plan = (heatmap) => ({ plans: [{ ...formal.plans[0], model: { ...formal.plans[0].model, heatmap } }] })

describe('formalHeatmapVisual on the fixture plan (with a comparison)', () => {
  it('is a figure named by its caption, every square group an image with a name, with a table fallback', () => {
    const figure = host.querySelector('figure.fv-visual')
    expect(host.querySelector(`#${figure.getAttribute('aria-labelledby')}`).textContent).toContain('Model arrows by start state and step')
    const svgs = [...host.querySelectorAll('svg:not(.fv-defs)')]
    expect(svgs.length).toBeGreaterThan(0)
    svgs.forEach((svg) => expect([svg.getAttribute('role'), Boolean(svg.getAttribute('aria-label'))]).toEqual(['img', true]))
    expect(host.querySelector('details table')).not.toBeNull()
    expect(host.innerHTML).not.toMatch(/NaN|undefined|Infinity/)
  })

  it('a switch for the old plan: at freeze (default) or final; one grid per mode', () => {
    const radios = [...host.querySelectorAll('.fv-toggle input[type="radio"]')]
    expect(radios.map((r) => [r.value, r.checked])).toEqual([['frozen', true], ['final', false]])
    expect(host.querySelectorAll('.fv-hm-mode')).toHaveLength(2)
  })

  it('one square per arrow, coloured both / model plan only / old plan only / neither; the tooltip names the cases or the reason', () => {
    const frozen = host.querySelector('.fv-hm-mode-frozen')
    // Row by row: arrow 1 (grid row, "x"), then arrow 3 (report row, Undo) and arrow 2 (report row, "x").
    expect([...frozen.querySelectorAll('rect[data-status]')].map((r) => r.dataset.status)).toEqual(['both', 'neither', 'model'])
    expect([...host.querySelectorAll('.fv-hm-mode-final rect[data-status]')].map((r) => r.dataset.status)).toEqual(['both', 'old', 'model'])
    const titles = [...frozen.querySelectorAll('rect[data-status] title')].map((t) => t.textContent)
    expect(titles[0]).toContain('Model plan: TC-01')
    expect(titles[0]).toContain('Old plan: TC-05 s2 (at freeze)')
    expect(titles[1]).toContain('Not tested: Undo is not armed by "x" (base P10)')
  })

  it('rows are From states, columns steps, with totals; summary tiles per mode', () => {
    const frozen = host.querySelector('.fv-hm-mode-frozen')
    expect([...frozen.querySelectorAll('.fv-hm-from')].map((e) => e.textContent)).toEqual(['Editor live, setting remove-from-grid', 'Editor live, setting remove-from-report', 'Total'])
    expect([...frozen.querySelectorAll('.fv-hm-step')].map((e) => e.textContent)).toEqual(['you choose Undo', 'you click "x" on a grid object'])
    expect([...frozen.querySelectorAll('.fv-hm-total b')].map((e) => e.textContent)).toEqual(['1', '2', '1', '2', '3'])
    const tiles = (mode) => [...host.querySelectorAll(`.fv-hm-mode-${mode} .fv-hm-tiles div`)].map((d) => d.textContent.replace(/\s+/g, ' ').trim())
    expect(tiles('frozen')).toEqual(['Arrows 3', 'Model plan covers 2', 'BCIN-6386 covers 1 at freeze', 'Both plans 1', 'Neither plan 1'])
    expect(tiles('final')).toEqual(['Arrows 3', 'Model plan covers 2', 'BCIN-6386 covers 2 final', 'Both plans 1', 'Neither plan 0'])
  })

  it('the table fallback lists every arrow with each plan\'s cover', () => {
    const rows = [...host.querySelectorAll('details table tbody tr')].map((tr) => [...tr.cells].map((c) => c.textContent))
    expect(rows).toHaveLength(3)
    expect(rows[2]).toEqual(['3', 'Editor live, setting remove-from-report', 'you choose Undo', 'Object back in the report', 'Not tested: Undo is not armed by "x" (base P10)', 'not exercised', 'TC-31 s4'])
  })
})

describe('formalHeatmapVisual edge cases', () => {
  it('no comparison: covered or not tested, no switch', () => {
    const arrows = [{ n: 1, from: 'A', step: 's', to: 'B', cases: ['TC-01'], notTested: null }, { n: 2, from: 'A', step: 's', to: 'C', cases: [], notTested: 'why' }]
    const html = dom(formalHeatmapVisual(plan(heatmapOf(arrows, null))))
    expect(html.querySelector('.fv-toggle')).toBeNull()
    expect([...html.querySelectorAll('rect[data-status]')].map((r) => r.dataset.status)).toEqual(['covered', 'not-tested'])
    expect(html.textContent).toContain('no old-plan comparison recorded')
  })

  it('a plan with no arrow table reads not recorded; no plan with a model: one line', () => {
    expect(dom(formalHeatmapVisual(plan(null))).textContent).toContain('arrows not recorded')
    expect(formalHeatmapVisual({ plans: [] })).toContain('No plan with a behavior model in this span.')
  })
})
