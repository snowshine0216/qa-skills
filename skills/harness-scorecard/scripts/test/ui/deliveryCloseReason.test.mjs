// @vitest-environment jsdom
// Feature delivery, T5 (SPEC-feature-delivery §5.2, §6): the "Why MOSS PRs were closed" tile, the close
// reason beside each closed MOSS PR in the defects dialog, and the "Why was MOSS's PR closed?" card in
// Needs your input, rendered for real into jsdom from the real API over the golden rows (goldenDelivery.mjs).
// In the golden rows #944 is replaced by MOSS's own productstrings#17589 (rule 2, owner 2026-11-24); the
// asked and answer tests use the variant "#944 without MOSS's later PR" (readGoldenAsked944).
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { applyCorrections } from '../../../../../lib/scorecard-ledger/corrections.mjs'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { renderQueue } from '../../../ui/js/render/queue.js'
import { unitsDialog } from '../../../ui/js/render/unitsPanel.js'
import { readGolden, readGoldenAsked944 } from '../metrics/delivery/goldenDelivery.mjs'

let ROWS, RECEIPTS, ASKED, ASKED_RECEIPTS
beforeAll(async () => {
  ({ rows: ROWS, receipts: RECEIPTS } = await readGolden())
  ;({ rows: ASKED, receipts: ASKED_RECEIPTS } = await readGoldenAsked944())
})
afterEach(() => { document.body.innerHTML = '' })

const getter = (rows, receipts = RECEIPTS) => (path, query = '') => apiResponse(path, new URLSearchParams(query), { rows, receipts, deliveryReleases: ['26.12'] }, '2026-11-24').body
const asked = () => getter(ASKED, ASKED_RECEIPTS)
const mount = (html) => { document.body.innerHTML = html; return document.body }
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim()
const EMPTY = { filters: {}, sorts: {}, pages: {} }
const ID_944 = 'delivery-pr:26.12:mstr-kiai/workstation-homescreen-admin#944:BCIN-10936'

const closeTile = (get) => {
  const fn = get('/api/functions').functions.find((f) => f.id === 'feature-delivery')
  const tiles = [...mount(functionPanel(fn, { delivery: get('/api/delivery', 'release=26.12&feature=BCIN-6386') })).querySelectorAll('.delivery-defect-tiles .tile')]
  return { heads: tiles.map((t) => t.querySelector('.tile-head span').textContent), tile: tiles.find((t) => t.querySelector('.tile-head span').textContent === 'moss.close-reason') }
}
const reasonLines = (tile) => [...tile.querySelectorAll('.close-reasons li')].map(text)

describe('Why MOSS PRs were closed: the tile (T5)', () => {
  it('sits in the defect section after wasted MOSS PRs: one line per code with a PR; golden has nothing asked', () => {
    const { heads, tile } = closeTile(getter(ROWS))
    expect(heads).toEqual(['rework.count', 'rework.time', 'rework.by-fixer', 'moss.wasted', 'moss.close-reason', 'regression.during-test', 'regression.after-delivery', 'customer.by-feature', 'attribution.checked'])
    expect(text(tile)).toContain('Why MOSS PRs were closed')
    expect(reasonLines(tile)).toEqual(['replaced 2', 'defect not valid 4'])
    expect(text(tile)).toContain('6 closed MOSS PRs')
    expect(tile.querySelector('[data-units="moss.close-reason"]').textContent).toBe('Show the 6 behind this')
  })

  it('variant: the asked count follows the code lines', () => {
    const { tile } = closeTile(asked())
    expect(reasonLines(tile)).toEqual(['replaced 1', 'defect not valid 4', 'asked 1 in Needs your input'])
    expect(text(tile)).toContain('6 closed MOSS PRs')
  })

  it('variant: after the owner answers #944 "other", other 1 and no asked line', () => {
    const answered = applyCorrections(ASKED, [{ id: 'c1', rowId: ID_944, field: 'facts.mossCloseReason', from: null, to: 'other', reason: 'strings are generated', actor: 'owner', at: '2026-11-24T09:00:00.000Z' }])
    expect(reasonLines(closeTile(getter(answered, ASKED_RECEIPTS)).tile)).toEqual(['replaced 1', 'defect not valid 4', 'other 1'])
  })
})

describe('the defects dialog: the close reason beside each closed MOSS PR (T5)', () => {
  const prLines = (get) => {
    const body = mount(unitsDialog({ title: 'Rework · BCIN-6386', formula: '' }, get('/api/rows', 'metric=rework.count&release=26.12&feature=BCIN-6386'), EMPTY))
    return (key) => [...[...body.querySelectorAll('tbody tr')].find((tr) => tr.textContent.includes(key)).querySelectorAll('.units-pr-line')].map(text)
  }
  const closeUnits = (get) => mount(unitsDialog({ title: 'Why MOSS PRs were closed', formula: '' }, get('/api/rows', 'metric=moss.close-reason&release=26.12&feature=BCIN-6386'), EMPTY))

  it('replaced or defect not valid; a merged PR carries none', () => {
    const lines = prLines(getter(ROWS))
    expect(lines('BCIN-10865')).toEqual(['workstation-homescreen-admin#939 MOSS · closed · close reason: replaced', 'productstrings#17539 person (kawang_mstr) · merged'])
    expect(lines('BCIN-10868')).toEqual(['web-dossier#25611 MOSS · closed · close reason: defect not valid'])
    expect(lines('BCIN-10936')).toEqual(['workstation-homescreen-admin#944 MOSS · closed · close reason: replaced', 'productstrings#17589 MOSS · merged'])
  })

  it('variant: an unsettled closed MOSS PR reads asked', () => {
    expect(prLines(asked())('BCIN-10936')).toEqual(['workstation-homescreen-admin#944 MOSS · closed · close reason: asked in Needs your input'])
  })

  it('the moss.close-reason units: all settled in golden, the Why names the replacing PR', () => {
    const body = closeUnits(getter(ROWS))
    expect([...body.querySelectorAll('.units-group h3')].map(text)).toEqual(['6 Settled (the reason is in the Why)'])
    expect(text(body)).toContain('replaced by kawang_mstr productstrings#17539 merged 2026-11-18 01:35 UTC')
    expect(text(body)).toContain("replaced by MOSS's own productstrings#17589 merged 2026-11-21 19:30 UTC")
  })

  it('variant: settled and asked groups', () => {
    expect([...closeUnits(asked()).querySelectorAll('.units-group h3')].map(text)).toEqual(['5 Settled (the reason is in the Why)', '1 Asked in Needs your input'])
  })
})

describe('Needs your input: "Why was MOSS\'s PR closed?" (T5)', () => {
  it('golden: no card', () => {
    expect(getter(ROWS)('/api/queue').items.filter((i) => i.kind === 'moss-close')).toEqual([])
  })

  it('variant: the PR linked, the defect as a Jira link with summary and resolution, the feature, the close comment, five codes and a reason box', () => {
    const items = asked()('/api/queue').items.filter((i) => i.kind === 'moss-close')
    const card = mount(renderQueue(items)).querySelector('.queue-item')
    expect(card.querySelector('.stage-tag').textContent).toBe('MOSS PR closed')
    expect(card.querySelector('a.queue-pr').getAttribute('href')).toBe('https://github.com/mstr-kiai/workstation-homescreen-admin/pull/944')
    expect(card.querySelector('a.queue-pr').textContent).toBe('workstation-homescreen-admin#944')
    expect(card.querySelector('.queue-question').textContent).toBe("Why was MOSS's PR closed?")
    const defect = card.querySelector('.queue-defect')
    expect(defect.querySelector('a.jira-link').getAttribute('href')).toBe('https://strategyagile.atlassian.net/browse/BCIN-10936')
    expect(text(defect)).toBe('BCIN-10936 [Filter memory] defect 14 found in new feature testing · resolved Done · feature BCIN-6386')
    expect(text(card.querySelector('.queue-comment'))).toBe('enli_mstr 2026-11-21: string will update automatically. close PR')
    expect([...card.querySelectorAll('[data-answer]')].map((b) => [b.dataset.item, b.dataset.answer, b.textContent])).toEqual([
      [`moss-close:${ID_944}`, 'wrong-fix', 'wrong fix'], [`moss-close:${ID_944}`, 'incomplete', 'incomplete'], [`moss-close:${ID_944}`, 'replaced', 'replaced'],
      [`moss-close:${ID_944}`, 'defect-not-valid', 'defect not valid'], [`moss-close:${ID_944}`, 'other', 'other'],
    ])
    expect(card.querySelector(`textarea[data-reason-for="moss-close:${ID_944}"]`)).toBeTruthy()
    expect(text(card.querySelector('.queue-reason'))).toContain('Why (required)')
  })

  it('variant: no close comment says so; markup in a comment is escaped', () => {
    const [item] = asked()('/api/queue').items.filter((i) => i.kind === 'moss-close')
    expect(text(mount(renderQueue([{ ...item, closeComment: null }])).querySelector('.queue-comment'))).toBe('no reviewer comment')
    const html = renderQueue([{ ...item, closeComment: { ...item.closeComment, body: '<img src=x onerror=alert(1)>' } }])
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
  })
})
