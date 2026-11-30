import { describe, it, expect } from 'vitest'
import { stampWindowOf } from '../../lib/cost/stampWindow.mjs'

const s = (sessionId, startedAt, endedAt) => ({ runtime: 'claude', sessionId, startedAt, endedAt })

describe('stampWindowOf', () => {
  it('is the chosen stamp\'s own window when it has both ends', () => {
    expect(stampWindowOf(s('A', '2026-11-28T04:54:36Z', '2026-11-28T06:12:00Z'), [])).toEqual({ startedAt: '2026-11-28T04:54:36Z', endedAt: '2026-11-28T06:12:00Z' })
  })

  // BCFR-7092/20261128T0454Z: opened in session A (never closed there), closed by its fork B.
  it('an open stamp takes the latest end another stamp of the folder recorded after it started', () => {
    const chosen = s('A', '2026-11-28T04:54:36.045Z', null)
    const others = [s('B', null, '2026-11-28T06:24:34.408Z'), s('C', '2026-11-28T01:00:00Z', '2026-11-28T02:00:00Z')]
    expect(stampWindowOf(chosen, others)).toEqual({ startedAt: '2026-11-28T04:54:36.045Z', endedAt: '2026-11-28T06:24:34.408Z' })
  })

  it('stays open (null) when no other stamp ended after it started', () => {
    expect(stampWindowOf(s('A', '2026-11-28T04:54:36Z', null), [s('C', '2026-11-28T01:00:00Z', '2026-11-28T02:00:00Z')]).endedAt).toBeNull()
  })

  it('an unreadable time is null, never guessed', () => {
    expect(stampWindowOf(s('A', 'nope', 'later'), [])).toEqual({ startedAt: null, endedAt: null })
  })
})
