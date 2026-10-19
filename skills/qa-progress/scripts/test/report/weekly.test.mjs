import { expect, test } from 'vitest'
import { trailingWeeks, weekClosedBy } from '../../lib/report/weekly.mjs'

test('R-T11-08 a cutoff inside a week reports that week to date, labelled partial (Friday partial)', () => {
  expect(weekClosedBy('2026-10-16T16:00:00+08:00')).toEqual({ kind: 'week', start: '2026-10-12T00:00:00+08:00',
    end: '2026-10-19T00:00:00+08:00', cutoff: '2026-10-16T16:00:00+08:00', partial: true })
})

test('R-T11-08 a Monday 00:00 cutoff reports the week that just ended, complete', () => {
  expect(weekClosedBy('2026-10-19T00:00:00+08:00')).toMatchObject({ start: '2026-10-12T00:00:00+08:00',
    end: '2026-10-19T00:00:00+08:00', partial: false })
  expect(weekClosedBy('2026-10-18T16:00:00Z')).toMatchObject({ start: '2026-10-12T00:00:00+08:00', partial: false })
})

test('R-T11-08 the trend reads the four complete weeks before the report week, oldest first', () => {
  const weeks = trailingWeeks(weekClosedBy('2026-10-16T16:00:00+08:00'))
  expect(weeks.map(week => [week.start.slice(0, 10), week.end.slice(0, 10), week.partial])).toEqual([
    ['2026-09-14', '2026-09-21', false], ['2026-09-21', '2026-09-28', false],
    ['2026-09-28', '2026-10-05', false], ['2026-10-05', '2026-10-12', false]])
})
