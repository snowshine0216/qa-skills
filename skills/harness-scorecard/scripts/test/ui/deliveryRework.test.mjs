// @vitest-environment jsdom
// Feature delivery, T4 (SPEC-feature-delivery §5, §6): the rework time, fixer split and wasted MOSS PR tiles,
// the feature table's PR columns and the PRs under each defect in the units panel, rendered for real into
// jsdom from the real API over the rows the real readers make from the golden fixtures (goldenDelivery.mjs).
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { unitsDialog } from '../../../ui/js/render/unitsPanel.js'
import { readGolden } from '../metrics/delivery/goldenDelivery.mjs'

let get, fn, delivery
beforeAll(async () => {
  const { rows, receipts } = await readGolden()
  const ledger = { rows, receipts, deliveryReleases: ['26.12'] }
  get = (path, query = '') => apiResponse(path, new URLSearchParams(query), ledger, '2026-11-24').body
  fn = get('/api/functions').functions.find((f) => f.id === 'feature-delivery')
  delivery = get('/api/delivery', 'release=26.12')
})
afterEach(() => { document.body.innerHTML = '' })

const mount = (html) => { document.body.innerHTML = html; return document.body }
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim()
const EMPTY = { filters: {}, sorts: {}, pages: {} }

describe('/api/delivery feature lines (T4)', () => {
  it('BCIN-6386: median rework days, the fixer split (non-zero classes) and wasted MOSS PRs k / n', () => {
    const f = delivery.features.find((x) => x.key === 'BCIN-6386')
    expect(f.reworkDays).toBeCloseTo(1.25, 9)
    expect(f.fixers).toEqual([{ code: 'moss', label: 'MOSS', count: 5 }, { code: 'hand-moss-closed', label: 'by hand, MOSS PR closed', count: 1 }])
    expect(f.wasted).toEqual({ k: 5, n: 12 })
    expect(delivery.features.find((x) => x.key === 'BCIN-6001')).toMatchObject({ reworkDays: null, fixers: [], wasted: { k: 0, n: 0 } })
  })
})

describe('Feature delivery tab, T4 tiles (jsdom)', () => {
  const tiles = () => [...mount(functionPanel(fn, { delivery })).querySelectorAll('.delivery-defect-tiles .tile')]

  it('the defect section: rework, rework time, who fixed it, wasted MOSS PRs, R1 — each opening its units', () => {
    expect(tiles().map((t) => t.querySelector('.tile-head span').textContent)).toEqual(['rework.count', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.during-test', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked'])
    tiles().slice(1, 4).forEach((t) => expect(t.querySelector('[data-units]')).toBeTruthy())
  })

  it('rework time: median, p75 and n (and pending), lower is better', () => {
    const tile = tiles()[1]
    expect(text(tile)).toContain('Rework time')
    expect(text(tile)).toContain('1.6 d median · p75 2.3 d · n 8 · 1 pending')
    expect(text(tile)).toContain('lower is better')
  })

  it('who fixed it: one line per class with its count and share of the Done defects; empty classes hidden', () => {
    const tile = tiles()[2]
    const lines = [...tile.querySelectorAll('.fixer-split li')].map(text)
    expect(lines).toEqual(['MOSS 5 63%', 'by hand, MOSS PR closed 1 13%', 'no PR found 2 25%'])
    expect(text(tile)).toContain('8 resolved Done')
    expect(tile.querySelector('.fixer-split [style*="width"]')).toBeTruthy()
  })

  it('wasted MOSS PRs: k of n, lower is better', () => {
    const tile = tiles()[3]
    expect(text(tile)).toContain('5 of 12 MOSS PRs')
    expect(text(tile)).toContain('lower is better')
    expect(tile.querySelector('[data-units="moss.wasted"]').textContent).toBe('Show the 12 behind this')
  })
})

describe('Feature delivery table, T4 columns (jsdom)', () => {
  it('rework days (median), a compact fixer split and wasted MOSS PRs per feature', () => {
    const table = mount(functionPanel(fn, { delivery })).querySelector('table.delivery-table')
    const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.replace(/[▲▼]/g, '').trim())
    expect(heads.slice(10, 16)).toEqual(['Defects', 'Rework', 'Rework days', 'Fixed by', 'Wasted MOSS PRs', 'R1'])
    const row = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('BCIN-6386'))
    const cells = [...row.children].map(text)
    expect(cells.slice(10, 15)).toEqual(['14', '6', '1.3 d', 'MOSS 5 · hand 1', '5 / 12'])
    expect(row.children[13].getAttribute('title')).toBe('MOSS 5 · by hand, MOSS PR closed 1')
    const none = [...table.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('BCIN-6001'))
    expect([...none.children].slice(12, 15).map(text)).toEqual(['—', '—', '—'])
  })
})

describe('units panel of one feature\'s defects: the PRs under each defect (T4)', () => {
  it('repo#number linked to the PR, its author class and state', () => {
    const rows = get('/api/rows', 'metric=rework.count&release=26.12&feature=BCIN-6386')
    const body = mount(unitsDialog({ title: 'Rework · BCIN-6386', formula: '' }, rows, EMPTY))
    const link = body.querySelector('a.units-pr[href="https://github.com/mstr-kiai/react-report-editor/pull/1899"]')
    expect(link.textContent).toBe('react-report-editor#1899')
    expect(text(link.closest('.units-pr-line'))).toBe('react-report-editor#1899 MOSS · merged')
    const row10865 = [...body.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('BCIN-10865'))
    expect([...row10865.querySelectorAll('.units-pr-line')].map(text)).toEqual([
      'workstation-homescreen-admin#939 MOSS · closed · close reason: replaced', 'productstrings#17539 person (kawang_mstr) · merged',
    ])
    const row10869 = [...body.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes('BCIN-10869'))
    expect(text(row10869.querySelector('.units-key'))).toContain('no PR found')
  })

  it('moss.wasted units: Wasted / Used groups, each MOSS PR under its defect key with the PR linked', () => {
    const rows = get('/api/rows', 'metric=moss.wasted&release=26.12&feature=BCIN-6386')
    const body = mount(unitsDialog({ title: 'Wasted MOSS PRs', formula: '' }, rows, EMPTY))
    expect([...body.querySelectorAll('.units-group h3')].map((h) => text(h))).toEqual(['5 Wasted: defect not resolved Done', '7 Used: defect resolved Done'])
    const pr = body.querySelector('a.units-pr[href="https://github.com/mstr-kiai/react-report-editor/pull/1927"]')
    expect(text(pr.closest('th'))).toContain('BCIN-10935')
    expect(text(pr.closest('tr'))).toContain('MOSS react-report-editor#1927 open · BCIN-10935 resolved Will Not Fix')
  })

  it('rework.time and rework.by-fixer units list the Done defects with their reasons', () => {
    const time = get('/api/rows', 'metric=rework.time&release=26.12&feature=BCIN-6386')
    expect(time.hits.map((u) => u.key)).toHaveLength(6)
    expect(time.labels).toMatchObject({ hits: 'Measured' })
    const fixer = get('/api/rows', 'metric=rework.by-fixer&release=26.12&feature=BCIN-6386')
    expect(fixer.hits.find((u) => u.key === 'BCIN-10865').reason.text).toMatch(/^by hand, MOSS PR closed · /)
  })

  it('the Why column wraps inside the dialog: its cell carries the wrapping class', () => {
    const rows = get('/api/rows', 'metric=rework.by-fixer&release=26.12&feature=BCIN-6386')
    const body = mount(unitsDialog({ title: 'Who fixed it', formula: '' }, rows, EMPTY))
    expect(body.querySelector('table.units-table td.units-why')).toBeTruthy()
    expect(body.querySelector('table.units-table th.units-key.units-key-wrap')).toBeTruthy()
  })
})
