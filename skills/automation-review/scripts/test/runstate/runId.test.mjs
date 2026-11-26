import { describe, it, expect } from 'vitest'
import { reviewDateIn, allocateRun, newestRunOf } from '../../lib/runstate/runId.mjs'

describe('reviewDateIn', () => {
  it('is the calendar date in the profile time zone', () => {
    // 2026-11-18T17:30Z is already 11-19 in Shanghai (UTC+8)
    expect(reviewDateIn(new Date('2026-11-18T17:30:00Z'), 'Asia/Shanghai')).toBe('2026-11-19')
    expect(reviewDateIn(new Date('2026-11-18T15:30:00Z'), 'Asia/Shanghai')).toBe('2026-11-18')
  })
})

describe('allocateRun', () => {
  it('uses the bare date when no folder exists', () => {
    expect(allocateRun('reporteditor', '2026-11-18', [])).toEqual({ folder: '2026-11-18', n: 1, runId: 'reporteditor:2026-11-18' })
  })

  it('uses -2 when the date folder exists', () => {
    expect(allocateRun('reporteditor', '2026-11-18', ['2026-11-18', '2026-11-17'])).toEqual({
      folder: '2026-11-18-2', n: 2, runId: 'reporteditor:2026-11-18-2',
    })
  })

  it('takes the next free suffix and ignores unrelated names', () => {
    const existing = ['2026-11-18', '2026-11-18-2', '2026-11-18-3', 'registry', '2026-11-18-x']
    expect(allocateRun('afternoon', '2026-11-18', existing).folder).toBe('2026-11-18-4')
  })

  it('fills from the highest suffix, not a gap', () => {
    expect(allocateRun('afternoon', '2026-11-18', ['2026-11-18', '2026-11-18-3']).n).toBe(4)
  })
})

describe('newestRunOf (#1265/#1266: the run that owns a date\'s publish copy)', () => {
  it('is the run of the highest suffix of the date', () => {
    expect(newestRunOf('x', '2026-11-24', ['2026-11-24', '2026-11-24-2', '2026-11-23', '2026-11-25'])).toBe('x:2026-11-24-2')
    expect(newestRunOf('x', '2026-11-24', ['2026-11-24-3', '2026-11-24'])).toBe('x:2026-11-24-3')
    expect(newestRunOf('x', '2026-11-24', ['2026-11-24', 'registry'])).toBe('x:2026-11-24')
  })

  it('is null when no folder of the date exists', () => {
    expect(newestRunOf('x', '2026-11-24', ['2026-11-23', '2026-11-24-x'])).toBeNull()
  })
})
