// Cost · time · model: the sessions behind the Spend (SPEC-unit-details §2.4). Pure HTML.
import { describe, expect, it } from 'vitest'
import { costBlock, sessionsBlock } from '../../../ui/js/render/fnCost.js'

const member = (patch = {}) => ({
  rowId: 'session-usage:claude:df5ecbea', runtime: 'claude', sessionId: 'df5ecbea', startedAt: '2026-11-18T06:04:59.812Z', endedAt: '2026-11-18T07:02:35.302Z',
  skills: ['defect-verify'], runs: ['defect-verify/BCED-8036/20261118T0604Z-claude'], keys: ['BCED-8036', 'BCVE-11686'],
  model: 'claude-opus-5-5', costUsd: 14.47, activeMs: 3580870, costNote: null, timeNote: null, ...patch,
})

describe('sessionsBlock', () => {
  it('a collapsed list with one row per session: start, skill, tickets, model, spend, active time', () => {
    const html = sessionsBlock({ members: [member()], shared: [] })
    expect(html).toContain('<details class="cost-sessions">')
    expect(html).toContain('Sessions behind this (1)')
    expect(html).toContain('2026-11-18 06:04 UTC')
    expect(html).toContain('defect-verify')
    expect(html).toContain('BCED-8036')
    expect(html).toContain('$14.47')
    expect(html).toContain('claude-opus-5-5')
  })
  it('a session with no cost says why instead of a number', () => {
    const html = sessionsBlock({ members: [member({ costUsd: null, activeMs: null, model: null, costNote: 'no cost record yet: Claude Code writes it when the session ends; the next collect after that reads it' })], shared: [] })
    expect(html).toContain('no cost record yet: Claude Code writes it when the session ends')
    expect(html).not.toContain('$14.47')
  })
  it('a session split by its runs shows the part the Spend counts and the rest of session left out', () => {
    const html = sessionsBlock({ members: [member({ costUsd: 10, counted: { costUsd: 6, activeMs: 1000, outsideUsd: 4 } })], shared: [] })
    expect(html).toContain('$6.00 of $10.00')
    expect(html).toContain('$4.00 outside its runs, not counted')
  })
  it('a session whose run split did not add up says it is counted whole, not split', () => {
    const html = sessionsBlock({ members: [member({ unreconciled: true })], shared: [] })
    expect(html).toContain('$14.47')
    expect(html).toContain('run split did not add up: counted as a whole session')
    expect(sessionsBlock({ members: [member()], shared: [] })).not.toContain('did not add up')
  })
  it('shared sessions are listed apart as not counted; nothing at all → a note', () => {
    expect(sessionsBlock({ members: [], shared: [member()] })).toContain('Shared with another function, not counted (1)')
    expect(sessionsBlock({ members: [], shared: [] })).toContain('No session in this span.')
    expect(sessionsBlock(undefined)).toBe('')
  })
})

describe('costBlock skill table', () => {
  const result = { kind: 'ratio', state: 'unavailable', reason: 'NO_SUCCESS_METRIC', reasons: [], value: null, notes: {} }
  const total = { kind: 'total', state: 'unavailable', reason: 'NO_SESSIONS', reasons: [], value: null }
  const fn = {
    id: 'automation-review', totals: { cost: total, time: total }, turnaround: [], sessions: null,
    skills: [{ key: 'areviewfile', label: 'automation-review file', success: null, models: [], results: Object.fromEntries(['cost.coverage', 'cost.per-success', 'cost.per-run', 'tokens.per-success', 'time.active-per-success', 'time.active-per-run'].map((id) => [id, result])) }],
  }
  it('a skill with no success metric yet says so instead of "success = null"', () => {
    const html = costBlock(fn)
    expect(html).toContain('no success metric yet')
    expect(html).not.toContain('success = null')
  })
})

describe('costBlock totals notes', () => {
  const total = (patch) => ({ kind: 'total', state: 'ok', reasons: [], value: 6, k: 1, n: 1, ...patch })
  const fn = (cost) => ({ id: 'automation-review', totals: { cost, time: total({}) }, turnaround: [], sessions: null, skills: [] })
  it('names the usage outside every run window, never counted', () => {
    const html = costBlock(fn(total({ sharedAcross: { sessions: 0, costUsd: 0 }, notes: { outsideRunWindows: { sessions: 1, costUsd: 4 } } })))
    expect(html).toContain('+ $4.00 outside run windows in 1 session, not counted')
  })
  it('no outside usage → no note', () => {
    expect(costBlock(fn(total({ notes: { outsideRunWindows: { sessions: 0, costUsd: 0 } } })))).not.toContain('outside run windows')
  })
})
