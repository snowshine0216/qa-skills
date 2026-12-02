// @vitest-environment jsdom
// Defect verify outcome cards (top of the tab), the "Why it did not pass" panels and the table's Jira links.
import { afterEach, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { receipt } from '../metrics/taskMetricFixtures.mjs'
import { outcomeCards, whySection } from '../../../ui/js/render/fnDefectVerifyOutcomes.js'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { defectVerifyRows } from './defectVerifyFixtures.mjs'

const OUTCOMES = {
  tried: 4,
  cards: [
    { id: 'fixed', value: 2, parts: { held: 1, awaitingOwner: 1, reopened: 0, other: 0 } }, { id: 'notFixed', value: 0 },
    { id: 'blocked', value: 1 }, { id: 'skipped', value: 1, parts: { notInEnv: 0, noEnv: 1 } }, { id: 'notTestable', value: 0 },
  ],
  why: [
    { id: 'blocked', total: 1, categories: [{ id: 'feature-flag', defects: [{ key: 'BCIN-9', detail: 'flag x is off' }] }] },
    { id: 'reopened', total: 0, categories: [] },
    { id: 'skipped', total: 1, categories: [{ id: 'NO_ENV', defects: [{ key: 'BCFR-1', detail: 'PQ2SM' }] }] },
    { id: 'notTestable', total: 0, categories: [] },
  ],
}
const mount = (html) => { document.body.innerHTML = `<main>${html}</main>`; return document.body }
const text = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''
afterEach(() => { document.body.innerHTML = '' })

describe('outcomeCards', () => {
  it('Tried first, then each outcome with its share of tried', () => {
    const cards = [...mount(outcomeCards(OUTCOMES)).querySelectorAll('.dv-out-cards .fn-count')].map((c) => text(c.querySelector('dt')) + ' | ' + text(c.querySelector('dd')))
    expect(cards).toEqual(['Defects AI tried to verify | 4', 'Verified fixed | 2 50% of tried', 'Still reproduces | 0 0% of tried',
      'Blocked | 1 25% of tried', 'Skipped | 1 25% of tried', 'Not AI-testable | 0 0% of tried'])
  })

  it('the share strip draws only non-zero outcomes and names them all in its label', () => {
    const bar = mount(outcomeCards(OUTCOMES)).querySelector('.dv-out-bar')
    expect(bar.querySelectorAll('.dv-seg')).toHaveLength(3)
    expect(bar.getAttribute('aria-label')).toBe('Verified fixed 2, Still reproduces 0, Blocked 1, Skipped 1, Not AI-testable 0 of 4 tried')
  })

  it('nothing tried: no cards', () => {
    expect(outcomeCards({ tried: 0, cards: [], why: [] })).toBe('')
  })
})

describe('whySection', () => {
  it('four panels; a category names itself in words with its defects as Jira links, the reason as tooltip', () => {
    const root = mount(whySection(OUTCOMES))
    expect([...root.querySelectorAll('.dv-why h3')].map(text)).toEqual(['Why blocked 1', 'Why it came back 0', 'Why skipped 1', 'Why not AI-testable 0'])
    const link = root.querySelector('.dv-why-keys a')
    expect(link.href).toBe('https://strategyagile.atlassian.net/browse/BCIN-9')
    expect(link.title).toBe('flag x is off')
    expect(text(root.querySelector('.dv-why-head span'))).toBe('Fix gated off by a feature flag')
    expect(text(root.querySelectorAll('.dv-why')[1])).toContain('None in this span.')
  })
})

describe('Defect verify tab', () => {
  const ledger = { rows: defectVerifyRows, receipts: ['taskmetrics', 'jira', 'usage'].map((id) => receipt(id)) }
  const fn = apiResponse('/api/functions', new URLSearchParams(), ledger, '2026-11-30').body.functions.find((f) => f.id === 'defect-verify')

  it('opens with the outcome cards, then Why it did not pass before the Verify section', () => {
    const html = functionPanel(fn)
    expect(html.indexOf('dv-out-cards')).toBeGreaterThan(-1)
    expect(html.indexOf('dv-out-cards')).toBeLessThan(html.indexOf('h-dv-why'))
    expect(html.indexOf('h-dv-why')).toBeLessThan(html.indexOf('h-defect-verify-0'))
  })

  it('every defect key in Tickets behind this is a Jira link; the expand checkbox stays beside it', () => {
    const root = mount(functionPanel(fn))
    const th = root.querySelector('tbody.dv-defect[data-defect="BCIN-1"] tr.dv-row th')
    expect(th.querySelector('a.jira-link').href).toBe('https://strategyagile.atlassian.net/browse/BCIN-1')
    expect(th.querySelector('a.jira-link').closest('label')).toBeNull()
    expect(th.querySelector('input.dv-pick')).not.toBeNull()
  })
})
