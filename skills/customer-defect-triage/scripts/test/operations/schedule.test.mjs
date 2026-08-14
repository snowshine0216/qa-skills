import { describe, expect, it } from 'vitest'
import {
  countMissedHourlyTriggers, expectedHourlyTicks, SHANGHAI_TZ,
} from '../../lib/operations/schedule.mjs'
import matrix from '../fixtures/hourly-run-resume-crash-matrix.json' with { type: 'json' }

describe('hourly Asia/Shanghai schedule', () => {
  it('expects 168 hourly 24x7 ticks for a Shanghai week including weekends', () => {
    const ticks = expectedHourlyTicks(matrix.schedule.weekStart, matrix.schedule.weekEnd)
    expect(SHANGHAI_TZ).toBe('Asia/Shanghai')
    expect(ticks).toHaveLength(168)
    expect(ticks[0]).toBe(matrix.schedule.weekStart)
    expect(new Set(ticks.map((iso) => new Date(iso).getUTCDay())).size).toBeGreaterThanOrEqual(7)
  })

  it('counts a missed hourly trigger without inventing a catch-up reservation', () => {
    const missed = matrix.cases.find((row) => row.kind === 'missed-trigger')
    expect(countMissedHourlyTriggers(missed.expectedTicks, missed.actualTicks))
      .toBe(missed.detectableMissedCount)
    expect(countMissedHourlyTriggers(
      expectedHourlyTicks(matrix.schedule.weekStart, matrix.schedule.weekEnd),
      expectedHourlyTicks(matrix.firedTicks.start, matrix.schedule.weekEnd),
    )).toBe(0)
  })
})
