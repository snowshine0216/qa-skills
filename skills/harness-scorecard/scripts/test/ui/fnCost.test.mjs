// Cost · time · model: the sessions behind the Spend (SPEC-unit-details §2.4). Pure HTML.
import { describe, expect, it } from 'vitest'
import { sessionsBlock } from '../../../ui/js/render/fnCost.js'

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
  it('shared sessions are listed apart as not counted; nothing at all → a note', () => {
    expect(sessionsBlock({ members: [], shared: [member()] })).toContain('Shared with another function, not counted (1)')
    expect(sessionsBlock({ members: [], shared: [] })).toContain('No session in this span.')
    expect(sessionsBlock(undefined)).toBe('')
  })
})
