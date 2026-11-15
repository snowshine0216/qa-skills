import { describe, expect, it } from 'vitest'
import { daysBetween, episodesOf } from '../../../lib/readers/skills/episodes.mjs'

const ev = (date, ref = `r-${date}`) => ({ date, ref })
const dates = (episodes) => episodes.map((episode) => episode.map((e) => e.date))

describe('episodesOf (Grok rule: new episode after a gap of more than 14 days)', () => {
  it.each([
    ['empty input', [], []],
    ['one item', [ev('2026-10-01')], [['2026-10-01']]],
    ['gap of exactly 14 days stays in one episode', [ev('2026-10-01'), ev('2026-10-15')], [['2026-10-01', '2026-10-15']]],
    ['gap of 15 days splits', [ev('2026-10-01'), ev('2026-10-16')], [['2026-10-01'], ['2026-10-16']]],
    ['chained small gaps stay together', [ev('2026-10-01'), ev('2026-10-10'), ev('2026-10-20'), ev('2026-10-30')], [['2026-10-01', '2026-10-10', '2026-10-20', '2026-10-30']]],
    ['unsorted input is sorted first', [ev('2026-11-01'), ev('2026-10-01'), ev('2026-10-05')], [['2026-10-01', '2026-10-05'], ['2026-11-01']]],
  ])('%s', (_name, input, expected) => {
    expect(dates(episodesOf(input))).toEqual(expected)
  })

  it('orders same-day evidence by ref and does not mutate its input', () => {
    const input = Object.freeze([ev('2026-10-02', 'b'), ev('2026-10-02', 'a')])
    expect(episodesOf(input)[0].map((e) => e.ref)).toEqual(['a', 'b'])
    expect(input.map((e) => e.ref)).toEqual(['b', 'a'])
  })

  it('honours a custom gap', () => {
    expect(dates(episodesOf([ev('2026-10-01'), ev('2026-10-04')], 2))).toEqual([['2026-10-01'], ['2026-10-04']])
  })

  it('daysBetween counts whole UTC days', () => {
    expect(daysBetween('2026-10-01', '2026-10-15')).toBe(14)
  })
})
