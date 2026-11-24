// @vitest-environment jsdom
// The Feature delivery tab renders for real into jsdom (SPEC-feature-delivery §6, plan T2): its tab,
// the release picker, the five tiles with their units links, the feature table, the Overview card,
// and no cost, time or model panel. Bodies come from the real API over real-shaped rows.
import { afterEach, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel, overviewCards, renderTabs } from '../../../ui/js/render/fnPanel.js'
import { unitsDialog } from '../../../ui/js/render/unitsPanel.js'
import { RECEIPTS, ROWS } from '../metrics/delivery/deliveryFixtures.mjs'

const ledger = { rows: ROWS, receipts: RECEIPTS, deliveryReleases: ['26.12', '27.1'] }
const get = (path, query = '') => apiResponse(path, new URLSearchParams(query), ledger, '2026-11-24').body
const functions = get('/api/functions').functions
const fn = functions.find((f) => f.id === 'feature-delivery')
const delivery = get('/api/delivery', 'release=26.12')
const mount = (html) => { document.body.innerHTML = html; return document.body }
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim()

afterEach(() => { document.body.innerHTML = '' })

describe('Feature delivery tab (jsdom)', () => {
  it('is the last tab', () => {
    const tabs = [...mount(renderTabs('feature-delivery')).querySelectorAll('[role="tab"]')].map((t) => t.textContent)
    expect(tabs.at(-1)).toBe('Feature delivery')
    expect(document.querySelector('#tab-feature-delivery').getAttribute('aria-selected')).toBe('true')
  })

  it('a release picker lists the tracked releases, newest first, with the shown one selected', () => {
    const select = mount(functionPanel(fn, { delivery })).querySelector('select[data-delivery-release]')
    expect([...select.options].map((o) => o.value)).toEqual(['27.1', '26.12'])
    expect(select.value).toBe('26.12')
    expect(select.closest('label').textContent).toContain('Release')
  })

  it('tiles: lead time (median, p75, n) and the three stage medians, then loop-backs, each opening its units', () => {
    const body = mount(functionPanel(fn, { delivery }))
    const tiles = [...body.querySelectorAll('.delivery-tiles .tile')]
    expect(tiles.map((t) => t.querySelector('.tile-head span').textContent)).toEqual([
      'delivery.lead-time', 'delivery.stage-time.dev', 'delivery.stage-time.wait', 'delivery.stage-time.validation', 'delivery.loop-backs',
    ])
    expect(text(tiles[0])).toContain('Lead time')
    expect(text(tiles[0])).toContain('7 d median · p75 10.2 d · n 4')
    expect(text(tiles[0])).toContain('2 pending')
    expect(text(tiles[1])).toContain('3 d')
    expect(text(tiles[4])).toContain('2')
    expect(tiles[0].querySelector('[data-units="delivery.lead-time"]').textContent).toBe('Show the 6 behind this')
    expect(tiles[4].querySelector('[data-units="delivery.loop-backs"]').textContent).toBe('Show the 8 behind this')
  })

  it('defect tiles (T3): rework (Done, unresolved, features) and R1 (rate, k / n), each opening its units', () => {
    const tiles = [...mount(functionPanel(fn, { delivery })).querySelectorAll('.delivery-defect-tiles .tile')]
    expect(tiles.map((t) => t.querySelector('.tile-head span').textContent)).toEqual(['rework.count', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.during-test', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked'])
    expect(text(tiles[0])).toContain('Rework')
    expect(text(tiles[0])).toContain('6 resolved Done · 1 unresolved · in 1 of 9 features')
    expect(tiles[0].querySelector('[data-units="rework.count"]').textContent).toBe('Show the 7 behind this')
    expect(text(tiles[5])).toContain('R1')
    expect(text(tiles[5])).toContain('1 / 15')
    expect(text(tiles[5])).toContain('lower is better')
    expect(tiles[5].querySelector('[data-units="regression.during-test"]').textContent).toBe('Show the 15 behind this')
  })

  it('the Defects cell opens that feature\'s defects in the units panel; no defect is a plain dash', () => {
    const table = mount(functionPanel(fn, { delivery })).querySelector('table.delivery-table')
    const button = table.querySelector('button[data-units="rework.count"][data-units-for="BCIN-6386"]')
    expect(button.textContent.trim()).toBe('14')
    expect(button.getAttribute('aria-label')).toBe('Show the 14 defects of BCIN-6386')
    const none = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('BCIN-7002'))
    expect(none.querySelector('[data-units-for]')).toBeNull()
  })

  it('has no cost, time, model or spend panel', () => {
    const body = mount(functionPanel(fn, { delivery }))
    expect(text(body)).not.toMatch(/Cost · time · model|Spend|AI active time|\$0/)
    expect(body.querySelector('.fn-models')).toBeNull()
  })

  it('the feature table: Jira key, kind, status, dates, lead and stage days, loop-backs and the AI tested mark', () => {
    const table = mount(functionPanel(fn, { delivery })).querySelector('table.delivery-table')
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent.replace(/[▲▼]/g, '').trim())).toEqual([
      'Feature', 'Kind', 'Status', 'In Progress', 'Done / Validated', 'Lead time', 'Dev', 'Waiting for QA', 'Validation', 'Loop-backs', 'Defects', 'Rework', 'Rework days', 'Fixed by', 'Wasted MOSS PRs', 'R1', 'R2', 'Customer', 'AI tested',
    ])
    const first = table.querySelector('tbody tr')
    expect(first.querySelector('a.jira-link').getAttribute('href')).toBe('https://strategyagile.atlassian.net/browse/BCIN-6386')
    expect([...first.children].map(text)).toEqual(['BCIN-6386Feature BCIN-6386', 'ER story', 'Done', '2026-11-13', '2026-11-24', '10.8 d', '4 d', '1.5 d', '5.3 d', '1', '14', '6', '3 d', 'no PR 6', '—', '0 / 14', '0', '0', 'AI tested']) // no PR rows here: Jira resolution dates
    expect(table.querySelectorAll('tbody tr')).toHaveLength(9)
    const unread = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('BCIN-7007'))
    expect(unread.querySelector('td[title="transitions unreadable (CHANGELOG_UNREADABLE)"]')).toBeTruthy()
  })

  it('sorts by a column header, filters by kind, AI tested and project, and scrolls inside its frame', () => {
    const tables = { sorts: { 'delivery-features': { column: 'lead', dir: 'desc' } }, filters: {} }
    const body = mount(functionPanel(fn, { delivery }, tables))
    expect(body.querySelector('table.delivery-table tbody tr th').textContent).toContain('BCIN-6386')
    expect([...body.querySelectorAll('select[data-table="delivery-features"]')].map((s) => s.dataset.column)).toEqual(['kind', 'ai', 'project', 'status'])
    expect(body.querySelector('table.delivery-table').closest('.table-scroll')).toBeTruthy()
    const story = mount(functionPanel(fn, { delivery }, { filters: { 'delivery-features': { kind: 'ER story' } } }))
    expect(story.querySelectorAll('table.delivery-table tbody tr')).toHaveLength(1)
  })

  it('loading, and no tracked release, are said in words', () => {
    expect(text(mount(functionPanel(fn, {})))).toContain('Loading the release')
    expect(text(mount(functionPanel(fn, { delivery: { release: null, releases: [], metrics: [], features: [] } })))).toContain('No release is tracked yet')
  })

  it('the Overview card shows lead time and loop-backs of the newest release, and no spend', () => {
    const card = [...mount(overviewCards(functions)).querySelectorAll('.fn-card')].find((c) => c.querySelector('h3').textContent === 'Feature delivery')
    expect(text(card)).toContain('Release 27.1')
    expect(text(card.querySelector('.fn-headline'))).toContain('Lead time')
    expect(text(card)).not.toMatch(/Spend|AI active time/)
    expect(card.querySelector('a.fn-link').getAttribute('href')).toBe('#feature-delivery')
  })
})

describe('units panel of one feature\'s defects (T3)', () => {
  it('groups Rework / Left out with status, resolution and Regression under each key, and the reason', () => {
    const rows = get('/api/rows', 'metric=rework.count&release=26.12&feature=BCIN-6386')
    const body = mount(unitsDialog({ title: 'Rework · BCIN-6386', formula: '' }, rows, { filters: {}, sorts: {}, pages: {} }))
    expect([...body.querySelectorAll('.units-group h3')].map((h) => text(h))).toEqual(['6 Rework (resolved Done)', '8 Left out'])
    expect(body.querySelector('.units-group a.jira-link').textContent).toMatch(/^BCIN-10/)
    expect(text(body)).toContain('Closed · Will Not Fix · Regression: Found by new feature testing')
    expect(text(body)).toContain('resolved Will Not Fix: not rework')
  })
})

describe('units panel of a delivery tile', () => {
  it('names the groups Measured / Pending / Left out (empty groups hidden) and links each feature to Jira', () => {
    const rows = get('/api/rows', 'metric=delivery.lead-time&release=26.12')
    const body = mount(unitsDialog({ title: 'Lead time', formula: '' }, rows, { filters: {}, sorts: {}, pages: {} }))
    expect([...body.querySelectorAll('.units-group h3')].map((h) => text(h))).toEqual(['4 Measured', '2 Pending', '3 Left out'])
    expect(body.querySelector('.units-group a.jira-link').textContent).toMatch(/^BCIN-/)
    expect(text(body)).toContain('In Progress 2026-11-13 → Done 2026-11-24: 10.8 days')
  })
})
