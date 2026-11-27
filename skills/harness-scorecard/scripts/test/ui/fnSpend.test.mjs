// @vitest-environment jsdom
// The Spend tile of a function tab (SPEC-verify-areview-cost §4.8 "USD", D1, D9; §3 rule 2). Totals
// include priced sessions, so the tile reads "Spend" with how many were priced and why, and the usage
// it leaves out (outside every run window; shared with another function) sits right next to it.
// Rendered for real into jsdom from /api/functions-shaped data; no mocks.
import { afterEach, describe, expect, it } from 'vitest'
import { costBlock } from '../../../ui/js/render/fnCost.js'

const total = (patch = {}) => ({
  metricId: 'cost.total:defect-verify', kind: 'total', state: 'ok', reason: null, reasons: [], value: 35.75, k: 3, n: 3,
  sharedAcross: { sessions: 0, costUsd: 0 }, notes: { outsideRunWindows: { sessions: 0, costUsd: 0 }, splitSessions: 0 },
  pricedSessions: { sessions: 0, costUsd: 0 }, ...patch,
})
const member = (id, patch = {}) => ({
  rowId: `session-usage:claude:${id}`, runtime: 'claude', sessionId: id, startedAt: '2026-11-18T06:04:59.812Z', endedAt: null,
  skills: ['defect-verify'], runs: [], keys: ['BCED-1'], model: 'claude-opus-5-5', costUsd: 10, costSource: 'reported', activeMs: 1000, costNote: null, timeNote: null, ...patch,
})
const fnOf = (cost, members = []) => ({ id: 'defect-verify', totals: { cost, time: total({ value: 1000 }) }, turnaround: [], skills: [], sessions: { members, shared: [] } })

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
  it('no priced session → no priced note', () => {
    expect(spendTile(mount(fnOf(total()))).querySelector('.spend-priced')).toBeNull()
  })
  it('"N priced" names why: no reported total, or a reported total that covered only the last process', () => {
    const members = [
      member('a', { costSource: 'priced', costUsd: 9.5, reportedPartialUsd: 3.1 }),
      member('b', { costSource: 'priced', costUsd: 2 }),
      member('c'),
    ]
    const note = spendTile(mount(fnOf(total({ pricedSessions: { sessions: 2, costUsd: 11.5 } }), members))).querySelector('.spend-priced')
    expect(text(note)).toBe('2 priced ($11.50): 1 with no reported total · 1 reported $3.10 for its last process only')
    expect(note.getAttribute('title')).toContain('Priced from the session transcript at the repo rate table')
    expect(note.getAttribute('title')).toContain('covered only the last process of a resumed session')
  })
  it('with no session list, the count still shows with the general reason', () => {
    const fn = { ...fnOf(total({ pricedSessions: { sessions: 1, costUsd: 4 } })), sessions: null }
    expect(text(spendTile(mount(fn)).querySelector('.spend-priced'))).toBe('1 priced ($4.00)')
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
