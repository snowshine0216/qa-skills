import { describe, it, expect } from 'vitest'
import { summarizeOccupiedIntervals } from '../intervalUnion.mjs'

describe('summarizeOccupiedIntervals', () => {
  it('returns zeros and null gap bounds for an empty list', () => {
    expect(summarizeOccupiedIntervals([])).toEqual({
      recorded_span_sum_ms: 0,
      occupied_interval_union_ms: 0,
      largest_gap_ms: 0,
      largest_gap_started_at: null,
      largest_gap_ended_at: null,
    })
  })

  it('sums a single recorded span and reports no gap', () => {
    const result = summarizeOccupiedIntervals([{
      started_at: '2026-09-10T12:00:00.000Z',
      ended_at: '2026-09-10T12:10:00.000Z',
      duration_ms: 600000,
    }])
    expect(result.recorded_span_sum_ms).toBe(600000)
    expect(result.occupied_interval_union_ms).toBe(600000)
    expect(result.largest_gap_ms).toBe(0)
    expect(result.largest_gap_started_at).toBeNull()
    expect(result.largest_gap_ended_at).toBeNull()
  })

  it('counts overlap once in the occupied-interval union', () => {
    const result = summarizeOccupiedIntervals([
      {
        started_at: '2026-09-10T12:00:00.000Z',
        ended_at: '2026-09-10T12:10:00.000Z',
        duration_ms: 600000,
      },
      {
        started_at: '2026-09-10T12:05:00.000Z',
        ended_at: '2026-09-10T12:15:00.000Z',
        duration_ms: 600000,
      },
    ])
    expect(result.recorded_span_sum_ms).toBe(1200000)
    expect(result.occupied_interval_union_ms).toBe(900000)
    expect(result.largest_gap_ms).toBe(0)
  })

  it('finds the largest gap between sorted occupied intervals', () => {
    const result = summarizeOccupiedIntervals([
      {
        started_at: '2026-09-10T12:00:00.000Z',
        ended_at: '2026-09-10T13:50:22.266Z',
        duration_ms: 6622266,
      },
      {
        started_at: '2026-09-11T00:33:59.899Z',
        ended_at: '2026-09-11T00:50:00.000Z',
        duration_ms: 960101,
      },
    ])
    expect(result.largest_gap_ms).toBe(38617633)
    expect(result.largest_gap_started_at).toBe('2026-09-10T13:50:22.266Z')
    expect(result.largest_gap_ended_at).toBe('2026-09-11T00:33:59.899Z')
    expect(result.recorded_span_sum_ms).toBe(6622266 + 960101)
    expect(result.largest_gap_reason).toBeUndefined()
  })

  it('cites parent_idle_after_spawn when a wait abuts the largest gap end', () => {
    const intervals = [
      {
        started_at: '2026-09-10T12:00:00.000Z',
        ended_at: '2026-09-10T13:50:22.266Z',
        duration_ms: 6622266,
      },
      {
        started_at: '2026-09-11T00:33:59.899Z',
        ended_at: '2026-09-11T00:50:00.000Z',
        duration_ms: 960101,
      },
    ]
    const waits = [{
      reason: 'parent_idle_after_spawn',
      at: '2026-09-11T00:33:59.899Z',
    }]
    const result = summarizeOccupiedIntervals(intervals, waits)
    expect(result.largest_gap_reason).toBe('parent_idle_after_spawn')
    expect(result.largest_gap_ended_at).toBe('2026-09-11T00:33:59.899Z')
  })

  it('uses duration_ms for the recorded span sum when timestamps are absent', () => {
    const result = summarizeOccupiedIntervals([
      { duration_ms: 1304165 },
      { duration_ms: 1000 },
    ])
    expect(result.recorded_span_sum_ms).toBe(1305165)
    expect(result.occupied_interval_union_ms).toBe(0)
    expect(result.largest_gap_ms).toBe(0)
  })

  it('does not mutate the input intervals', () => {
    const intervals = [
      { started_at: '2026-09-10T12:00:00.000Z', ended_at: '2026-09-10T12:01:00.000Z' },
    ]
    const frozen = JSON.parse(JSON.stringify(intervals))
    summarizeOccupiedIntervals(intervals)
    expect(intervals).toEqual(frozen)
  })

  it('names the union occupied-interval, not browser-active time', () => {
    const result = summarizeOccupiedIntervals([])
    expect(result).toHaveProperty('occupied_interval_union_ms')
    expect(result).not.toHaveProperty('browser_active_ms')
    expect(result).not.toHaveProperty('browser_active_time_ms')
  })
})
