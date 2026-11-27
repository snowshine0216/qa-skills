// @vitest-environment jsdom
// The Spend tile of a function tab (SPEC-verify-areview-cost §4.8 "USD", D1; SPEC-records-only). The tile reads
// "Spend", and the usage it leaves out (outside every run window; shared with another function) sits right next to it.
// Rendered for real into jsdom from /api/functions-shaped data; no mocks.
import { afterEach, describe, expect, it } from 'vitest'
import { costBlock } from '../../../ui/js/render/fnCost.js'

const total = (patch = {}) => ({
  metricId: 'cost.total:defect-verify', kind: 'total', state: 'ok', reason: null, reasons: [], value: 35.75, k: 3, n: 3,
  sharedAcross: { sessions: 0, costUsd: 0 }, notes: { outsideRunWindows: { sessions: 0, costUsd: 0 }, splitSessions: 0 },
  pricedSessions: { sessions: 0, costUsd: 0 }, ...patch,
})
const fnOf = (cost) => ({ id: 'defect-verify', totals: { cost, time: total({ value: 1000 }) }, turnaround: [], skills: [] })

const mount = (fn) => {
  document.body.innerHTML = costBlock(fn)
  return document.body
}
const spendTile = (root) => [...root.querySelectorAll('.stat')].find((s) => s.querySelector('.stat-label')?.textContent === 'Spend')
const text = (el) => el?.textContent.replace(/\s+/g, ' ').trim() ?? ''

afterEach(() => { document.body.innerHTML = '' })

describe('Spend tile (jsdom)', () => {
  it('reads "Spend", not "Spend (reported)"; the page never says "never priced"', () => {
    const root = mount(fnOf(total()))
    expect(spendTile(root)).toBeTruthy()
    expect(root.textContent).not.toContain('Spend (reported)')
    expect(root.textContent).not.toMatch(/never priced/i)
    expect(root.textContent).not.toMatch(/reported by the (agent )?runtimes? only/i)
  })
  // T41: records carry no priced-session split, so the tile has no "N priced" note, even for an old payload.
  it('no priced note, even when a total still names priced sessions', () => {
    expect(spendTile(mount(fnOf(total({ pricedSessions: { sessions: 2, costUsd: 11.5 } })))).querySelector('.spend-priced')).toBeNull()
  })
})

describe('Usage the Spend leaves out, next to it (jsdom)', () => {
  it('outside every run window: "+ $Y outside run windows in N sessions, not counted"', () => {
    const tile = spendTile(mount(fnOf(total({ notes: { outsideRunWindows: { sessions: 2, costUsd: 12.25 }, splitSessions: 2 } }))))
    expect(text(tile.querySelector('.spend-outside'))).toBe('+ $12.25 outside run windows in 2 sessions, not counted')
  })
  it('shared with another function: "+ $Z shared with another function in N sessions, not counted"', () => {
    const tile = spendTile(mount(fnOf(total({ sharedAcross: { sessions: 1, costUsd: 3 } }))))
    expect(text(tile.querySelector('.spend-shared'))).toBe('+ $3.00 shared with another function in 1 session, not counted')
  })
  it('nothing left out → neither note', () => {
    const tile = spendTile(mount(fnOf(total())))
    expect(tile.querySelector('.spend-outside')).toBeNull()
    expect(tile.querySelector('.spend-shared')).toBeNull()
  })
})

describe('Records behind the Spend (jsdom, SPEC-records-only T39)', () => {
  it('each record row names its path and its cost', () => {
    const records = [{ rowId: 'r', path: 'defect-verify/BCED-1/r/metrics/BCED-1.json', date: '2026-11-18', skill: 'defect-verify', taskType: 'defect_verification',
      runId: 'r', key: 'BCED-1', model: 'claude-opus-5-5', costUsd: 9.5, costSource: 'transcript', elapsedSeconds: 60, backfillFrom: null, costNote: null, attempts: [] }]
    const root = mount({ ...fnOf(total()), records })
    const row = root.querySelector('.cost-sessions-table tbody tr')
    expect(text(row.querySelector('td:nth-child(4)'))).toContain('$9.50')
    expect(text(row)).toContain('defect-verify/BCED-1/r/metrics/BCED-1.json')
  })
})
