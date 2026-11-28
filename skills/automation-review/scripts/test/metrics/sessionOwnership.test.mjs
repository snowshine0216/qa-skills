import { describe, expect, it } from 'vitest'
import { ownedIntervals } from '../../lib/metrics/sessionOwnership.mjs'

const window = (owner, startedAt, endedAt) => ({ owner, startedAt, endedAt })
const now = new Date('2026-11-28T11:00:00Z')

describe('ownedIntervals', () => {
  it('assigns overlap to the latest-opened run and returns to the earlier run when it closes', () => {
    const first = window('/run/a', '2026-11-28T10:00:00Z', '2026-11-28T10:10:00Z')
    const second = window('/run/b', '2026-11-28T10:03:00Z', '2026-11-28T10:07:00Z')
    const windows = [first, second]
    expect(ownedIntervals({ current: first, windows, now })).toEqual([
      { since: '2026-11-28T10:00:00.000Z', until: '2026-11-28T10:03:00.000Z' },
      { since: '2026-11-28T10:07:00.000Z', until: '2026-11-28T10:10:00.000Z' },
    ])
    expect(ownedIntervals({ current: second, windows, now })).toEqual([
      { since: '2026-11-28T10:03:00.000Z', until: '2026-11-28T10:07:00.000Z' },
    ])
  })

  it('uses owner path as a stable tie-break for identical starts', () => {
    const a = window('/run/a', '2026-11-28T10:00:00Z', '2026-11-28T10:01:00Z')
    const b = window('/run/b', a.startedAt, a.endedAt)
    expect(ownedIntervals({ current: a, windows: [b, a], now })).toHaveLength(1)
    expect(ownedIntervals({ current: b, windows: [b, a], now })).toEqual([])
  })
})
