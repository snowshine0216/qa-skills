// @vitest-environment jsdom
// A fix unit in "Show the N behind this" shows its PR under the key: a link and its opened and merged
// days (SPEC-areview-metric-fixes ask 5). Pure HTML from /api/rows, rendered into jsdom.
import { afterEach, describe, expect, it } from 'vitest'
import { unitsDialog } from '../../../ui/js/render/unitsPanel.js'

const pr = (patch = {}) => ({
  ref: 'mstr-kiai/web-dossier#42', url: 'https://github.com/mstr-kiai/web-dossier/pull/42',
  openedAt: '2026-10-02', mergedAt: '2026-10-03', state: 'MERGED', source: 'recorded', ...patch,
})
const fixUnit = (patch = {}) => ({
  rowId: 'fix:areview:TC1:2026-10-01', key: 'TC1', title: 'JOB_A', feature: null, run: 'automation-review', date: '2026-10-01',
  reason: { code: 'reverted', text: 'PR reverted' }, corrected: false, answers: [], evidenceId: null, pr: pr(), ...patch,
})
const META = { title: 'Fixes that stayed green 14 days', formula: '' }
const render = (unit) => {
  document.body.innerHTML = unitsDialog(META, { metric: 'fix.success', hits: [], misses: [unit], pending: [], leftOut: [] }, { filters: {}, sorts: {}, pages: {} })
  return document.querySelector('#units-misses th.units-key, .units-key')
}

afterEach(() => { document.body.innerHTML = '' })

describe('units dialog: a fix unit with a PR', () => {
  it('shows the key, then the PR as a link opening a new tab', () => {
    const cell = render(fixUnit())
    expect(cell.textContent).toContain('TC1')
    const a = cell.querySelector('a')
    expect(a.getAttribute('href')).toBe('https://github.com/mstr-kiai/web-dossier/pull/42')
    expect(a.getAttribute('target')).toBe('_blank')
    expect(a.getAttribute('rel')).toBe('noopener noreferrer')
    expect(a.textContent).toBe('mstr-kiai/web-dossier#42')
  })
  it('notes the opened and merged days', () => {
    expect(render(fixUnit()).querySelector('.units-pr-days').textContent).toBe('opened 2026-10-02 · merged 2026-10-03')
  })
  it('omits a missing day and says not merged for a PR closed without merge', () => {
    expect(render(fixUnit({ pr: pr({ mergedAt: null, state: 'OPEN' }) })).querySelector('.units-pr-days').textContent).toBe('opened 2026-10-02')
    expect(render(fixUnit({ pr: pr({ mergedAt: null, state: 'CLOSED' }) })).querySelector('.units-pr-days').textContent).toBe('opened 2026-10-02 · not merged')
    expect(render(fixUnit({ pr: pr({ openedAt: null, mergedAt: null, state: 'OPEN' }) })).querySelector('.units-pr-days')).toBeNull()
  })
  it('escapes the ref and the URL', () => {
    const html = unitsDialog(META, { metric: 'fix.success', hits: [], misses: [fixUnit({ pr: pr({ ref: '<b>x</b>', url: 'https://x/"onmouseover="y' }) })], pending: [], leftOut: [] }, { filters: {}, sorts: {}, pages: {} })
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;')
    expect(html).not.toContain('"onmouseover="')
  })
  it('a fix unit without a PR shows only its key', () => {
    const cell = render(fixUnit({ pr: null }))
    expect(cell.querySelector('a')).toBeNull()
    expect(cell.querySelector('.units-pr-days')).toBeNull()
    expect(cell.textContent.trim()).toBe('TC1automation-review')
  })
  it('shows the run or origin under the key', () => {
    expect(render(fixUnit({ run: 'qa-wdio-fix-jobs' })).querySelector('.units-run').textContent).toBe('qa-wdio-fix-jobs')
  })
})
