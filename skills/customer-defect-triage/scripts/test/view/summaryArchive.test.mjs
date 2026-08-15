import { describe, expect, it } from 'vitest'
import { listSummaryDates, putTodaySummary, readSummaryDate, writeTodaySummary } from '../../lib/view/summaryArchive.mjs'

describe('summaryArchive', () => {
  it('always includes today even when the archive is empty', () => {
    expect(listSummaryDates({}, '2026-08-15')).toEqual(['2026-08-15'])
    expect(listSummaryDates({ '2026-08-14': { date: '2026-08-14' } }, '2026-08-15'))
      .toEqual(['2026-08-15', '2026-08-14'])
  })

  it('writes only the Shanghai day for now and leaves past dates intact', () => {
    const prior = putTodaySummary({}, '2026-08-14', { cards: { movedOut: { count: 1 } } })
    const next = writeTodaySummary(prior, '2026-08-14T16:00:00.000Z', { cards: { movedOut: { count: 9 } } })
    expect(prior['2026-08-14'].cards.movedOut.count).toBe(1)
    expect(next['2026-08-14'].cards.movedOut.count).toBe(1)
    expect(next['2026-08-15'].cards.movedOut.count).toBe(9)
  })

  it('lists at most 90 dates and does not mutate a past day when writing today', () => {
    const prior = putTodaySummary({}, '2026-08-14', { cards: { movedOut: { count: 1 } } })
    const next = putTodaySummary(prior, '2026-08-15', { cards: { movedOut: { count: 3 } } })
    expect(prior['2026-08-14'].cards.movedOut.count).toBe(1)
    expect(next['2026-08-14'].cards.movedOut.count).toBe(1)
    expect(next['2026-08-15'].cards.movedOut.count).toBe(3)
    expect(listSummaryDates(next, '2026-08-15')).toEqual(['2026-08-15', '2026-08-14'])
    expect(readSummaryDate(next, '2026-08-14', '2026-08-15').cards.movedOut.count).toBe(1)
    expect(readSummaryDate(next, '2026-05-01', '2026-08-15')).toBe(null)
  })

  it('lists exactly 90 dates from a 91-date archive and drops the oldest', () => {
    const newest = '2026-08-15'
    const archive = Object.fromEntries(Array.from({ length: 91 }, (_, index) => {
      const date = new Date(Date.parse(`${newest}T00:00:00.000Z`) - index * 86_400_000)
        .toISOString().slice(0, 10)
      return [date, { date }]
    }))
    const listed = listSummaryDates(archive, newest)
    expect(listed).toHaveLength(90)
    expect(listed[0]).toBe(newest)
    expect(listed.at(-1)).toBe('2026-05-18')
    expect(listed).not.toContain('2026-05-17')
    expect(readSummaryDate(archive, '2026-05-17', newest)).toBe(null)
  })
})
