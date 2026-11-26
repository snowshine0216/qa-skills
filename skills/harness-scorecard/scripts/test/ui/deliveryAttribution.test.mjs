// @vitest-environment jsdom
// Feature delivery, T6 (SPEC-feature-delivery §5.3, §6): the R2 and customer tiles, the feature table's
// R2 and Customer columns, and the units dialogs with the method on each attributed defect, rendered for
// real into jsdom from the real API over the attribution fixture (metrics/delivery/attributionFixtures.mjs).
import { afterEach, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { unitsDialog } from '../../../ui/js/render/unitsPanel.js'
import { ATTRIBUTION_ROWS } from '../metrics/delivery/attributionFixtures.mjs'
import { receipt } from '../metrics/delivery/deliveryFixtures.mjs'

const get = (path, query = '') => apiResponse(path, new URLSearchParams(query), { rows: ATTRIBUTION_ROWS, receipts: [receipt('26.12')], deliveryReleases: ['26.12'] }, '2026-11-24').body
const mount = (html) => { document.body.innerHTML = html; return document.body }
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim()
const EMPTY = { filters: {}, sorts: {}, pages: {} }
const fn = () => get('/api/functions').functions.find((f) => f.id === 'feature-delivery')
const panel = () => mount(functionPanel(fn(), { delivery: get('/api/delivery', 'release=26.12') }, EMPTY))
const tileOf = (body, id) => [...body.querySelectorAll('.delivery-defect-tiles .tile')].find((t) => t.querySelector('.tile-head span').textContent === id)

afterEach(() => { document.body.innerHTML = '' })

describe('R2 and customer tiles (T6)', () => {
  it('come last in the defect section, with the sample check beside them: R2 as k / n (lower is better), customers as mapped and not mapped', () => {
    const body = panel()
    const heads = [...body.querySelectorAll('.delivery-defect-tiles .tile')].map((t) => t.querySelector('.tile-head span').textContent)
    expect(heads.slice(-3)).toEqual(['regression.after-delivery', 'customer.by-feature', 'attribution.checked'])
    const r2 = tileOf(body, 'regression.after-delivery')
    expect(text(r2)).toContain('R2: regressions after delivery')
    expect(text(r2)).toContain('1 / 2')
    expect(text(r2)).toContain('lower is better')
    const customer = tileOf(body, 'customer.by-feature')
    expect(text(customer)).toContain('Customer defects by feature')
    expect(text(customer.querySelector('.tile-value'))).toBe('5 mapped · 1 not mapped causation 3 · jira 2 · blame 0')
    expect(customer.querySelector('[data-units="customer.by-feature"]').textContent).toBe('Show the 6 behind this')
  })
})

describe('feature table: R2 and Customer columns (T6)', () => {
  it('the API gives each feature its attributed R2 regressions (null when not delivered) and customer defects', () => {
    const lines = get('/api/delivery', 'release=26.12').features.map((f) => [f.key, f.r2, f.customers])
    expect(lines).toEqual([['BCIN-6000', 2, 4], ['BCIN-6001', null, 1], ['BCIN-7002', 0, 0]])
  })

  it('each non-zero count opens that feature\'s units; a feature not delivered has a dash under R2', () => {
    const body = panel()
    expect([...body.querySelectorAll('.delivery-table thead th')].map(text)).toEqual(expect.arrayContaining(['R2', 'Customer']))
    const row = (key) => [...body.querySelectorAll('.delivery-table tbody tr')].find((tr) => tr.textContent.includes(key))
    const r2 = row('BCIN-6000').querySelector('[data-units="regression.after-delivery"]')
    expect([r2.dataset.unitsFor, r2.textContent]).toEqual(['BCIN-6000', '2'])
    const customers = row('BCIN-6000').querySelector('[data-units="customer.by-feature"]')
    expect([customers.dataset.unitsFor, customers.textContent]).toEqual(['BCIN-6000', '4'])
    expect(row('BCIN-6001').querySelector('[data-units="regression.after-delivery"]')).toBeNull()
    expect(row('BCIN-7002').querySelector('[data-units="customer.by-feature"]')).toBeNull()
  })
})

describe('units dialogs show the method on each attributed defect (T6)', () => {
  it('customer.by-feature for BCIN-6000: every defect with its method under the key, the causation-only one too', () => {
    const rows = get('/api/rows', 'metric=customer.by-feature&release=26.12&feature=BCIN-6000')
    const body = mount(unitsDialog({ title: 'Customer defects by feature · BCIN-6000', formula: '' }, rows, EMPTY))
    expect([...body.querySelectorAll('.units-group h3')].map(text)).toEqual(['4 Mapped to a feature (the method is in the Why)'])
    const methods = [...body.querySelectorAll('tbody tr')].map((tr) => [tr.querySelector('a.jira-link')?.textContent, tr.querySelector('.units-method')?.textContent])
    expect(methods).toEqual(expect.arrayContaining([['BCIN-6160', 'method: jira'], ['BCIN-9003', 'method: causation'], ['BCIN-9005', 'method: causation'], ['BCVE-10283', 'method: causation']]))
  })

  it('customer.by-feature for the release: the not-mapped defect with its reason', () => {
    const rows = get('/api/rows', 'metric=customer.by-feature&release=26.12')
    const body = mount(unitsDialog({ title: 'Customer defects by feature', formula: '' }, rows, EMPTY))
    expect([...body.querySelectorAll('.units-group h3')].map(text)).toEqual(['5 Mapped to a feature (the method is in the Why)', '1 Not mapped (the reason is in the Why)'])
    const notMapped = [...body.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('BCIN-9001'))
    expect(text(notMapped.querySelector('.units-method'))).toBe('not mapped')
    expect(text(notMapped.querySelector('.units-why'))).toContain('parent BI-961 is outside the 26.12 population')
  })

  it('regression.after-delivery for BCIN-6000: the feature, its regressions with their methods in the Why', () => {
    const rows = get('/api/rows', 'metric=regression.after-delivery&release=26.12&feature=BCIN-6000')
    const body = mount(unitsDialog({ title: 'R2 · BCIN-6000', formula: '' }, rows, EMPTY))
    expect([...body.querySelectorAll('.units-group h3')].map(text)).toEqual(['1 With a regression after delivery'])
    expect(text(body.querySelector('.units-why'))).toContain('BCIN-6160 (jira: parent in BCIN-6000\'s family), BCIN-9003 (causation: introducing PR server#12147 carries BCIN-6100')
  })
})
