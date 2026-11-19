// Weekday slots (SPEC-scheduler "Owner change 2026-11-19"): the enabled weekdays at `at` in the
// profile time zone, rebuilt from the settings history. Pure: real values, no mocks.
// 2026-11-16 is a Monday. 13:30 Asia/Shanghai = 05:30Z.
import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../settings.mjs'
import { latestSlotAtOrBefore, nextSlotAfter, slotsBetween, zonedTime } from '../slots.mjs'

const TZ = 'Asia/Shanghai'
const defaults = defaultSettings('13:30')
const line = (changedAt, over = {}) => ({ profile: 'afternoon', enabled: true, days: ['mon', 'wed', 'fri'], at: '13:30', changedAt, by: 'cli', ...over })

describe('zonedTime', () => {
  it('a local clock time on a local date → the UTC instant (with and without DST)', () => {
    expect(new Date(zonedTime({ year: 2026, month: 11, day: 16, hour: 13, minute: 30 }, TZ)).toISOString()).toBe('2026-11-16T05:30:00.000Z')
    expect(new Date(zonedTime({ year: 2026, month: 10, day: 30, hour: 13, minute: 30 }, 'America/New_York')).toISOString()).toBe('2026-10-30T17:30:00.000Z')
    expect(new Date(zonedTime({ year: 2026, month: 11, day: 2, hour: 13, minute: 30 }, 'America/New_York')).toISOString()).toBe('2026-11-02T18:30:00.000Z')
  })
})

describe('slotsBetween', () => {
  it('no history → the default Mon / Wed / Fri slots, both ends inclusive', () => {
    expect(slotsBetween([], TZ, '2026-11-16T05:30:00Z', '2026-11-23T05:30:00Z', defaults)).toEqual([
      '2026-11-16T05:30:00Z', '2026-11-18T05:30:00Z', '2026-11-20T05:30:00Z', '2026-11-23T05:30:00Z',
    ])
  })

  it('a settings change puts its own slots in effect from its changedAt', () => {
    const history = [line('2026-11-18T06:00:00Z', { days: ['tue', 'thu'], at: '10:00' })]
    expect(slotsBetween(history, TZ, '2026-11-16T00:00:00Z', '2026-11-22T00:00:00Z', defaults)).toEqual([
      '2026-11-16T05:30:00Z', '2026-11-18T05:30:00Z', // defaults until Wed 14:00 local
      '2026-11-19T02:00:00Z', // Thu 10:00 local
    ])
  })

  it('a disabled period has no slots; enabling again resumes', () => {
    const history = [
      line('2026-11-16T06:00:00Z', { enabled: false, days: [] }),
      line('2026-11-20T00:00:00Z'),
    ]
    expect(slotsBetween(history, TZ, '2026-11-16T00:00:00Z', '2026-11-23T23:00:00Z', defaults)).toEqual([
      '2026-11-16T05:30:00Z', '2026-11-20T05:30:00Z', '2026-11-23T05:30:00Z',
    ])
  })

  it('a slot exactly at a changedAt belongs to the new settings', () => {
    const history = [line('2026-11-18T05:30:00Z', { enabled: false, days: [] })]
    expect(slotsBetween(history, TZ, '2026-11-16T00:00:00Z', '2026-11-20T23:00:00Z', defaults)).toEqual(['2026-11-16T05:30:00Z'])
  })

  it('history order in the input does not matter, and the input is not mutated', () => {
    const history = Object.freeze([line('2026-11-20T00:00:00Z'), line('2026-11-16T06:00:00Z', { enabled: false, days: [] })])
    expect(slotsBetween(history, TZ, '2026-11-16T00:00:00Z', '2026-11-21T00:00:00Z', defaults)).toEqual(['2026-11-16T05:30:00Z', '2026-11-20T05:30:00Z'])
  })

  it('weekdays are the profile time zone weekdays (a local Monday 06:00 is a UTC Sunday)', () => {
    const early = defaultSettings('06:00')
    expect(slotsBetween([], TZ, '2026-11-15T00:00:00Z', '2026-11-16T23:00:00Z', early)).toEqual(['2026-11-15T22:00:00Z'])
  })

  it('from after to → no slots', () => {
    expect(slotsBetween([], TZ, '2026-11-20T00:00:00Z', '2026-11-16T00:00:00Z', defaults)).toEqual([])
  })
})

describe('latestSlotAtOrBefore / nextSlotAfter (one settings value)', () => {
  it('finds the slot at or before an instant and the first one after it', () => {
    expect(latestSlotAtOrBefore(defaults, TZ, '2026-11-17T10:00:00Z')).toBe('2026-11-16T05:30:00Z')
    expect(latestSlotAtOrBefore(defaults, TZ, '2026-11-18T05:30:00Z')).toBe('2026-11-18T05:30:00Z')
    expect(nextSlotAfter(defaults, TZ, '2026-11-18T05:30:00Z')).toBe('2026-11-20T05:30:00Z')
    expect(nextSlotAfter(defaults, TZ, '2026-11-20T06:00:00Z')).toBe('2026-11-23T05:30:00Z')
  })

  it('disabled → null', () => {
    const off = { enabled: false, days: [], at: '13:30' }
    expect(latestSlotAtOrBefore(off, TZ, '2026-11-17T10:00:00Z')).toBeNull()
    expect(nextSlotAfter(off, TZ, '2026-11-17T10:00:00Z')).toBeNull()
  })
})
