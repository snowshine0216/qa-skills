// The Formal verification tab and its Overview card (SPEC-scorecard-formal-tab §3, §5). Pure HTML over the
// /api/functions body built from the fixture records.
import { describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel, overviewCards, renderTabs, tabFromHash } from '../../../ui/js/render/fnPanel.js'
import { formalLedger } from './formalLedger.mjs'

const body = apiResponse('/api/functions', new URLSearchParams(), formalLedger(), '2026-11-30').body
const fn = body.functions.find((f) => f.id === 'formal-verification')
const SECTIONS = ['What TLA+ did', 'What PBT did', 'Where the extra goes', 'Base health']

describe('Formal verification tab', () => {
  it('is a tab of its own, opened by its hash', () => {
    expect(renderTabs('formal-verification')).toContain('id="tab-formal-verification" aria-selected="true"')
    expect(tabFromHash('#formal-verification')).toBe('formal-verification')
  })

  it('four sections in order, each with its tiles', () => {
    const html = functionPanel(fn)
    const at = SECTIONS.map((title) => html.indexOf(`>${title}</h2>`))
    expect(at.every((i) => i > 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
    ;['formal.tla.plans', 'formal.tla.arrow-coverage', 'formal.tla.results-placed', 'formal.tla.able-to-fail', 'formal.pbt.runs', 'formal.pbt.replayed', 'formal.cost.model-share', 'formal.base.backlog-open']
      .forEach((id) => expect(html).toContain(`<span>${id}</span>`))
    expect(html).toContain('Model arrows covered by a case')
  })

  it('no target and no pass/fail colour on a formal tile; no generic cost block (the tab has its own)', () => {
    const html = functionPanel(fn)
    expect(html).not.toContain('lower is better')
    expect(html).not.toContain('Cost · time · model')
    expect(html).not.toMatch(/chip-(ok|fail)/)
  })

  it('the model share tile reads as a share of USD, not a k / n', () => {
    const share = { metricId: 'formal.cost.model-share', kind: 'rate', state: 'ok', value: 0.6, k: 1, n: 1, pending: 0, corrected: 0, ci: null, share: { part: 6, whole: 10, unit: 'usd' }, reasons: [] }
    const html = functionPanel({ ...fn, metrics: fn.metrics.map((m) => (m.metricId === share.metricId ? share : m)) })
    expect(html).toContain('<b>60%</b>')
    expect(html).toContain('$6.00 of $10.00 · 1 run')
    expect(html).not.toContain('<b>60%</b> <span class="note">1 / 1')
  })

  it('open backlog shows its split by surface', () => {
    expect(functionPanel(fn)).toContain('report-editor 15')
  })
})

describe('Overview: Formal verification card', () => {
  it('plans with a model, PBT runs, model share of cost and open backlog', () => {
    const html = overviewCards(body.functions)
    const card = html.slice(html.indexOf('href="#formal-verification"') - 400)
    ;['Plans with a model', 'PBT runs', 'Model share of plan cost', 'Open base backlog'].forEach((label) => expect(card).toContain(label))
    expect(card).toContain('not recorded')
  })
})
