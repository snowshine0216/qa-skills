import { describe, expect, it } from 'vitest'
import { nextReminderAt, dueCycleAt, expiredCyclesAt } from '../../../lib/notification/reminder/schedule.mjs'

describe('no-progress reminder schedule', () => {
  it('uses the fixed Monday anchor and fourteen-day cadence', () => {
    expect(nextReminderAt('2026-10-21T00:00:00.000Z')).toBe('2026-10-26T01:00:00.000Z')
    expect(nextReminderAt('2026-11-09T01:00:00.000Z')).toBe('2026-11-23T01:00:00.000Z')
    expect(nextReminderAt('2026-12-28T01:00:00.000Z')).toBe('2027-01-04T01:00:00.000Z')
  })

  it('accepts only the anchored Monday window and keeps same-day catch-up open', () => {
    expect(dueCycleAt('2026-11-09T00:59:59.999Z')).toBe(null)
    expect(dueCycleAt('2026-11-09T01:00:00.000Z')).toBe('2026-11-09T01:00:00.000Z')
    expect(dueCycleAt('2026-11-09T15:59:59.999Z')).toBe('2026-11-09T01:00:00.000Z')
    expect(dueCycleAt('2026-11-09T16:00:00.000Z')).toBe(null)
    expect(dueCycleAt('2026-11-10T00:00:00.000Z')).toBe(null)
    expect(dueCycleAt('2026-11-16T01:00:00.000Z')).toBe(null)
  })

  it('lists each expired anchored cycle for durable missed records', () => {
    expect(expiredCyclesAt('2026-11-10T00:00:00.000Z')).toEqual([
      '2026-10-26T01:00:00.000Z', '2026-11-09T01:00:00.000Z',
    ])
  })
})
