import { describe, expect, it } from 'vitest'
import { parseBuildNumber } from '../../lib/series/buildNumber.mjs'
import {
  CALENDAR_CEILING,
  CALENDAR_FLOOR,
  CALENDAR_SHAPED,
  calendarSortKey,
  classifySeries,
  isCalendarShaped,
  isTrackedCalendarRelease,
  sortCalendarNames,
  sortStandingBuckets,
} from '../../lib/series/defectRelease.mjs'
import {
  CALENDAR_EXAMPLES,
  RESEARCH_02_NAMES,
  STANDING_EXAMPLES,
} from './fixtures/names.mjs'

describe('isCalendarShaped / classifySeries', () => {
  it.each([
    ['26.07', 'calendar'],
    ['25.06.01', 'calendar'],
    ['23.12 (11.3.12)', 'calendar'],
  ])('classifies %j as calendar', (name, series) => {
    expect(isCalendarShaped(name)).toBe(true)
    expect(classifySeries(name)).toBe(series)
  })

  it.each([
    ['Never', 'standing'],
    ['Urgent Research', 'standing'],
    ['27-H1', 'standing'],
    ['Unscheduled', 'standing'],
    ['', 'standing'],
  ])('classifies %j as standing', (name, series) => {
    expect(isCalendarShaped(name)).toBe(false)
    expect(classifySeries(name)).toBe(series)
  })

  it.each(CALENDAR_EXAMPLES)('treats %j as calendar-shaped', (name) => {
    expect(CALENDAR_SHAPED.test(name)).toBe(true)
    expect(isCalendarShaped(name)).toBe(true)
    expect(classifySeries(name)).toBe('calendar')
  })

  it.each(STANDING_EXAMPLES)('rejects %j as calendar-shaped', (name) => {
    expect(CALENDAR_SHAPED.test(name)).toBe(false)
    expect(isCalendarShaped(name)).toBe(false)
    expect(classifySeries(name)).toBe('standing')
  })

  it('round-trips research 02 names without folding', () => {
    const classified = Object.fromEntries(
      RESEARCH_02_NAMES.map((name) => [name, classifySeries(name)]),
    )
    expect(classified).toEqual({
      Never: 'standing',
      'Urgent Research': 'standing',
      Unscheduled: 'standing',
      '': 'standing',
      Patch: 'standing',
      Roadmap: 'standing',
      '27-H1': 'standing',
      '25.06': 'calendar',
      '25.06.01': 'calendar',
      '23.12 (11.3.12)': 'calendar',
      '26.07': 'calendar',
    })
    expect(Object.keys(classified)).toHaveLength(11)
    expect(classified['25.06']).not.toBe(classified.Unscheduled)
    expect(classified['']).toBe('standing')
    expect(classified.Unscheduled).toBe('standing')
  })

  it('treats empty string as standing, not calendar', () => {
    expect(isCalendarShaped('')).toBe(false)
    expect(classifySeries('')).toBe('standing')
  })
})

describe('isTrackedCalendarRelease', () => {
  it('keeps calendar-shaped YY.MM names on or after 25.10 through 26.11 with no patch', () => {
    expect(CALENDAR_FLOOR).toEqual({ yy: 25, mm: 10 })
    expect(CALENDAR_CEILING).toEqual({ yy: 26, mm: 12 })
    expect(isTrackedCalendarRelease('25.10')).toBe(true)
    expect(isTrackedCalendarRelease('25.11')).toBe(true)
    expect(isTrackedCalendarRelease('25.12')).toBe(true)
    expect(isTrackedCalendarRelease('26.01')).toBe(true)
    expect(isTrackedCalendarRelease('26.07')).toBe(true)
    expect(isTrackedCalendarRelease('26.10')).toBe(true)
    expect(isTrackedCalendarRelease('26.11')).toBe(true)
  })

  it('drops names at or after exclusive ceiling 26.12', () => {
    expect(CALENDAR_CEILING).toEqual({ yy: 26, mm: 12 })
    expect(isTrackedCalendarRelease('26.12')).toBe(false)
    expect(isTrackedCalendarRelease('27.01')).toBe(false)
  })

  it('drops names below 25.10, dotted patches, and standing aliases', () => {
    expect(isTrackedCalendarRelease('25.09')).toBe(false)
    expect(isTrackedCalendarRelease('25.07')).toBe(false)
    expect(isTrackedCalendarRelease('24.12')).toBe(false)
    expect(isTrackedCalendarRelease('25.06')).toBe(false)
    expect(isTrackedCalendarRelease('25.06.01')).toBe(false)
    expect(isTrackedCalendarRelease('25.12.01')).toBe(false)
    expect(isTrackedCalendarRelease('26.10.01')).toBe(false)
    expect(isTrackedCalendarRelease('23.03 (11.3.9)')).toBe(false)
    expect(isTrackedCalendarRelease('Never')).toBe(false)
  })

  it('does not change calendar-shaped classification for dotted patches', () => {
    expect(isCalendarShaped('25.06.01')).toBe(true)
    expect(isTrackedCalendarRelease('25.06.01')).toBe(false)
  })

  it('keeps untracked calendar names calendar-shaped, not standing', () => {
    expect(isCalendarShaped('26.12')).toBe(true)
    expect(classifySeries('26.12')).toBe('calendar')
    expect(isTrackedCalendarRelease('26.12')).toBe(false)
  })

  it('excludes a parsed June token from the chart window and keeps October', () => {
    const june = parseBuildNumber('MicroStrategy ONE June 2025').calendar
    const october = parseBuildNumber('MicroStrategy ONE October 2025').calendar
    expect(june).toBe('25.06')
    expect(october).toBe('25.10')
    expect(isTrackedCalendarRelease(june)).toBe(false)
    expect(isTrackedCalendarRelease(october)).toBe(true)
    expect(isTrackedCalendarRelease('25.07')).toBe(false)
  })
})

describe('calendarSortKey', () => {
  it('parses YY.MM with missing patch as 0', () => {
    expect(calendarSortKey('26.07')).toEqual({ yy: 26, mm: 7, patch: 0 })
  })

  it('parses dotted patch without folding into the parent month', () => {
    expect(calendarSortKey('25.06')).toEqual({ yy: 25, mm: 6, patch: 0 })
    expect(calendarSortKey('25.06.01')).toEqual({ yy: 25, mm: 6, patch: 1 })
  })

  it('ignores parenthetical alias when building the sort key', () => {
    expect(calendarSortKey('23.12 (11.3.12)')).toEqual({ yy: 23, mm: 12, patch: 0 })
    expect(calendarSortKey('23.03 (11.3.9)')).toEqual({ yy: 23, mm: 3, patch: 0 })
  })

  it('returns null for standing names', () => {
    expect(calendarSortKey('Never')).toBeNull()
    expect(calendarSortKey('27-H1')).toBeNull()
    expect(calendarSortKey('')).toBeNull()
  })
})

describe('sortCalendarNames', () => {
  it('orders calendar names oldest to newest without folding dotted patches', () => {
    const sorted = sortCalendarNames([
      '25.06.01',
      '23.12 (11.3.12)',
      '25.06',
      '26.07',
      '23.03 (11.3.9)',
    ])
    expect(sorted).toEqual([
      '23.03 (11.3.9)',
      '23.12 (11.3.12)',
      '25.06',
      '25.06.01',
      '26.07',
    ])
    expect(sorted.indexOf('25.06')).not.toBe(sorted.indexOf('25.06.01'))
  })

  it('keeps 25.06 and 25.06.01 as two calendar buckets when both are present', () => {
    expect(sortCalendarNames(['25.06.01', '25.06'])).toEqual(['25.06', '25.06.01'])
  })

  it('dedupes by exact string and does not mutate the input', () => {
    const names = Object.freeze(['26.07', '25.06', '26.07', '25.06.01'])
    expect(sortCalendarNames(names)).toEqual(['25.06', '25.06.01', '26.07'])
    expect([...names]).toEqual(['26.07', '25.06', '26.07', '25.06.01'])
  })
})

const plantedStandingBuckets = () => [
  { name: 'Never', volume: 2 },
  { name: 'Urgent Research', volume: 99 },
  { name: 'Unscheduled', volume: 31 },
  { name: '', volume: 12 },
  { name: 'Patch', volume: 19 },
  { name: '27-H1', volume: 2 },
]

describe('sortStandingBuckets', () => {
  it('pins Never first and empty last even when volumes violate naive desc', () => {
    const buckets = plantedStandingBuckets()
    const sorted = sortStandingBuckets(buckets)
    expect(sorted.map((bucket) => bucket.name)).toEqual([
      'Never',
      'Urgent Research',
      'Unscheduled',
      'Patch',
      '27-H1',
      '',
    ])
    expect(sorted[0].volume).toBe(2)
    expect(sorted[0].volume).not.toBe(99)
    expect(sorted.at(-1).name).toBe('')
    const unscheduled = sorted.find((bucket) => bucket.name === 'Unscheduled')
    const empty = sorted.find((bucket) => bucket.name === '')
    expect(unscheduled.volume).toBe(31)
    expect(empty.volume).toBe(12)
    expect(unscheduled.volume).not.toBe(empty.volume)
  })

  it('does not mutate the input array or its objects', () => {
    const buckets = plantedStandingBuckets().map((bucket) => Object.freeze({ ...bucket }))
    Object.freeze(buckets)
    const snapshot = buckets.map((bucket) => ({ name: bucket.name, volume: bucket.volume }))
    sortStandingBuckets(buckets)
    expect(buckets.map((bucket) => ({ name: bucket.name, volume: bucket.volume }))).toEqual(snapshot)
  })

  it('tie-breaks remaining names by name ascending and keeps empty last at max volume', () => {
    const sorted = sortStandingBuckets([
      { name: '', volume: 100 },
      { name: 'Roadmap', volume: 19 },
      { name: 'Patch', volume: 19 },
      { name: 'Never', volume: 1 },
    ])
    expect(sorted.map((bucket) => bucket.name)).toEqual(['Never', 'Patch', 'Roadmap', ''])
  })
})
