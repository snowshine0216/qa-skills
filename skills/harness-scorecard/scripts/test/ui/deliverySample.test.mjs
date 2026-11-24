// @vitest-environment jsdom
// Feature delivery, T7 (SPEC-feature-delivery §5.3, §6): the "Check a sample" button beside the R2 and
// customer tiles (absent when read-only) with the last sample's date and how many cards are answered;
// the attribution.checked tile (overall and per method); the sample's refusals in plain English; the
// "Did <feature> cause <defect>?" card. Rendered for real into jsdom from the real API over the fixture.
import { afterEach, describe, expect, it } from 'vitest'
import { apiResponse } from '../../lib/ui/api.mjs'
import { functionPanel } from '../../../ui/js/render/fnPanel.js'
import { sampleOutcome } from '../../../ui/js/render/deliverySample.js'
import { renderQueue } from '../../../ui/js/render/queue.js'
import { receipt } from '../metrics/delivery/deliveryFixtures.mjs'
import { answered, lineAt, SAMPLE_AT, withSamples } from '../metrics/delivery/sampleFixtures.mjs'

const ledger = (rows) => ({ rows, receipts: [receipt('26.12')], deliveryReleases: ['26.12'] })
const get = (rows, path, query = '') => apiResponse(path, new URLSearchParams(query), ledger(rows), '2026-11-24').body
const mount = (html) => { document.body.innerHTML = html; return document.body }
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim()
const EMPTY = { filters: {}, sorts: {}, pages: {} }
const panel = (rows, readOnly) => {
  const fn = get(rows, '/api/functions').functions.find((f) => f.id === 'feature-delivery')
  return mount(functionPanel(fn, { delivery: get(rows, '/api/delivery', 'release=26.12'), access: { readOnly } }, EMPTY))
}
const tileOf = (body, id) => [...body.querySelectorAll('.delivery-defect-tiles .tile')].find((t) => t.querySelector('.tile-head span').textContent === id)
const RAW = withSamples([lineAt(SAMPLE_AT)])
const ANSWERED = answered(RAW, { 'BCIN-6160': 'right', 'BCIN-9003': 'wrong', 'BCIN-9005': 'right', 'BCVE-10283': 'cant-tell' })

afterEach(() => { document.body.innerHTML = '' })

describe('"Check a sample" (T7)', () => {
  it('writable: the button for the release, with the last sample\'s date and how many cards are answered', () => {
    const body = panel(ANSWERED, false)
    const box = body.querySelector('[data-sample-panel]')
    expect(box.closest('section').querySelector('.delivery-defect-tiles')).not.toBeNull()
    const button = box.querySelector('button[data-sample-check]')
    expect([button.textContent, button.dataset.sampleCheck]).toEqual(['Check a sample', '26.12'])
    expect(text(box.querySelector('.sample-last'))).toBe('Last sample 2026-11-24 · 4 of 5 cards answered')
    expect(box.querySelector('[data-sample-status]').getAttribute('role')).toBe('status')
  })

  it('read-only: no button, the last sample still shown', () => {
    const box = panel(ANSWERED, true).querySelector('[data-sample-panel]')
    expect(box.querySelector('button')).toBeNull()
    expect(text(box.querySelector('.sample-last'))).toBe('Last sample 2026-11-24 · 4 of 5 cards answered')
  })

  it('no sample yet says so', () => {
    const box = panel(withSamples([]), false).querySelector('[data-sample-panel]')
    expect(text(box.querySelector('.sample-last'))).toBe('No sample yet')
    expect(box.querySelector('button[data-sample-check]')).not.toBeNull()
  })
})

describe('attribution.checked tile (T7)', () => {
  it('sits beside R2 and customer: right k / n, the share, pending, and each method', () => {
    const tile = tileOf(panel(ANSWERED, true), 'attribution.checked')
    expect(text(tile)).toContain('Attributions checked')
    expect(text(tile.querySelector('.tile-value'))).toContain('2 / 3')
    expect(text(tile.querySelector('.delivery-methods'))).toBe('causation 1 / 2 · jira 1 / 1 · 1 waiting for your answer')
    expect(tile.querySelector('[data-units="attribution.checked"]')).not.toBeNull()
  })

  it('nothing answered yet: no number, and the waiting cards are named', () => {
    const tile = tileOf(panel(RAW, true), 'attribution.checked')
    expect(text(tile.querySelector('.tile-value'))).toContain('nothing to measure')
    expect(text(tile.querySelector('.tile-value'))).toContain('5 waiting for your answer')
    expect(text(tile.querySelector('.tile-value'))).not.toMatch(/\d+%/)
  })
})

describe('sampleOutcome: the server\'s answer in plain English', () => {
  it.each([
    [200, { sample: { features: ['A-1', 'A-2'], attributions: [{}, {}, {}] } }, true, 'Drew 2 features with 3 attributions. Their cards are in Needs your input.'],
    [409, { error: 'UNANSWERED_SAMPLE' }, false, 'The last sample of 26.12 still has unanswered cards. Answer them in Needs your input first.'],
    [422, { error: 'NO_ATTRIBUTIONS' }, false, 'No feature of 26.12 has an attribution yet, so there is nothing to sample.'],
    [403, { error: 'READ_ONLY' }, false, 'This page is read-only here. Samples are drawn only on the machine that runs the scorecard.'],
    [404, { error: 'UNTRACKED_RELEASE' }, false, '26.12 is not tracked.'],
    [500, { error: 'SERVER_ERROR' }, false, 'The server answered 500 (SERVER_ERROR).'],
  ])('%i %j', (status, body, ok, said) => {
    expect(sampleOutcome(status, body, '26.12')).toEqual({ ok, reload: ok, text: said })
  })
})

describe('the "Did <feature> cause <defect>?" card', () => {
  it('names the check, asks the question, shows the method and reason, offers the three answers and a required Why', () => {
    const items = get(RAW, '/api/queue').items.filter((i) => i.kind === 'attribution-check')
    const card = mount(renderQueue(items)).querySelector('.queue-item')
    expect(text(card.querySelector('.stage-tag'))).toBe('Attribution check')
    expect(text(card.querySelector('.queue-question'))).toBe('Did BCIN-6000 cause BCIN-6160?')
    expect(text(card)).toContain("method jira: parent in BCIN-6000's family")
    expect([...card.querySelectorAll('[data-answer]')].map((b) => b.textContent)).toEqual(['Right', 'Wrong', "Can't tell"])
    expect(text(card.querySelector('.queue-reason'))).toBe('Why (required)')
  })
})
