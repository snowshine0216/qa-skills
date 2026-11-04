import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'

// M5 (D2): the pure date model behind the range control, ◀ ▶ and the quick ranges. Every date is an
// Asia/Shanghai calendar day written YYYY-MM-DD; ranges are inclusive.
const asset = name => readFileSync(new URL(`../../../lib/dashboard/assets/${name}`, import.meta.url), 'utf8')
function load() {
  const dom = new JSDOM('<!doctype html>', { runScripts: 'outside-only' })
  dom.window.eval(asset('range/model.js'))
  return dom.window.qaRangeModel
}
const model = load()
const range = (start, end) => ({ start, end })

describe('date arithmetic', () => {
  it('adds days across month, year and leap boundaries', () => {
    expect(model.addDays('2026-10-31', 1)).toBe('2026-11-01')
    expect(model.addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(model.addDays('2028-02-28', 1)).toBe('2028-02-29')
    expect(model.addDays('2026-11-04', -13)).toBe('2026-10-22')
  })
  it('counts an inclusive range', () => {
    expect(model.length(range('2026-11-04', '2026-11-04'))).toBe(1)
    expect(model.length(range('2026-10-22', '2026-11-04'))).toBe(14)
  })
})

describe('quick ranges end today, in Shanghai days', () => {
  const today = '2026-11-04'
  it.each([
    ['today', '2026-11-04', '2026-11-04'],
    ['last-7', '2026-10-29', '2026-11-04'],
    ['last-14', '2026-10-22', '2026-11-04'],
    ['this-month', '2026-11-01', '2026-11-04'],
  ])('%s', (name, start, end) => {
    expect(model.quick(name, today)).toEqual(range(start, end))
    expect(model.activeQuick(range(start, end), today)).toBe(name)
  })
  it('names no quick range for any other range, and refuses an unknown name', () => {
    expect(model.activeQuick(range('2026-10-21', '2026-11-03'), today)).toBeNull()
    expect(() => model.quick('last-30', today)).toThrow('UNKNOWN_QUICK_RANGE')
  })
  it('prefers Today over This month on the 1st', () => {
    expect(model.activeQuick(range('2026-11-01', '2026-11-01'), '2026-11-01')).toBe('today')
  })
})

describe('◀ ▶ shift the view by its own length', () => {
  const today = '2026-11-04'
  it('moves a 14-day view back and forward by 14 days', () => {
    expect(model.shift(range('2026-10-22', '2026-11-04'), -1, today)).toEqual(range('2026-10-08', '2026-10-21'))
    expect(model.shift(range('2026-10-08', '2026-10-21'), 1, today)).toEqual(range('2026-10-22', '2026-11-04'))
  })
  it('moves a single day by one day', () => {
    expect(model.shift(range('2026-10-27', '2026-10-27'), -1, today)).toEqual(range('2026-10-26', '2026-10-26'))
    expect(model.shift(range('2026-10-27', '2026-10-27'), 1, today)).toEqual(range('2026-10-28', '2026-10-28'))
  })
  it('never moves forward past today: the last step lands on a view of the same length ending today', () => {
    expect(model.shift(range('2026-10-20', '2026-10-30'), 1, today)).toEqual(range('2026-10-25', '2026-11-04'))
    expect(model.canShiftForward(range('2026-10-22', '2026-11-04'), today)).toBe(false)
    expect(model.shift(range('2026-10-22', '2026-11-04'), 1, today)).toEqual(range('2026-10-22', '2026-11-04'))
    expect(model.canShiftForward(range('2026-10-22', '2026-11-03'), today)).toBe(true)
  })
  it('steps whole calendar months when the view is a month (D9)', () => {
    expect(model.shift(range('2026-11-01', '2026-11-04'), -1, today)).toEqual(range('2026-10-01', '2026-10-31'))
    expect(model.shift(range('2026-10-01', '2026-10-31'), -1, today)).toEqual(range('2026-09-01', '2026-09-30'))
    expect(model.shift(range('2026-09-01', '2026-09-30'), 1, today)).toEqual(range('2026-10-01', '2026-10-31'))
    expect(model.shift(range('2026-10-01', '2026-10-31'), 1, today)).toEqual(range('2026-11-01', '2026-11-04'))
    expect(model.shift(range('2028-03-01', '2028-03-31'), -1, '2028-04-02')).toEqual(range('2028-02-01', '2028-02-29'))
  })
  it('names the month views it steps by month', () => {
    expect(model.isMonth(range('2026-11-01', '2026-11-04'), today)).toBe(true)
    expect(model.isMonth(range('2026-10-01', '2026-10-31'), today)).toBe(true)
    expect(model.isMonth(range('2026-10-01', '2026-10-30'), today)).toBe(false)
    expect(model.isMonth(range('2026-11-01', '2026-11-01'), '2026-11-01')).toBe(false)
  })
  it('keeps a single day a day, even Today on the 1st', () => {
    expect(model.shift(range('2026-11-01', '2026-11-01'), -1, '2026-11-01')).toEqual(range('2026-10-31', '2026-10-31'))
  })
})

describe('picking a range takes two clicks', () => {
  it('first click anchors the start, second click closes the range', () => {
    const first = model.pick({ anchor: null }, '2026-10-22')
    expect(first).toEqual({ anchor: '2026-10-22', range: null })
    expect(model.pick(first, '2026-11-04')).toEqual({ anchor: null, range: range('2026-10-22', '2026-11-04') })
  })
  it('orders a second click before the anchor, and the same day twice is that one day', () => {
    expect(model.pick({ anchor: '2026-11-04' }, '2026-10-22').range).toEqual(range('2026-10-22', '2026-11-04'))
    expect(model.pick({ anchor: '2026-10-27' }, '2026-10-27').range).toEqual(range('2026-10-27', '2026-10-27'))
  })
})

describe('month grid', () => {
  it('lays out a Monday-first month with blanks outside it', () => {
    const weeks = model.monthGrid('2026-11')
    expect(weeks[0]).toEqual([null, null, null, null, null, null, '2026-11-01'])
    expect(weeks.at(-1)).toEqual(['2026-11-30', null, null, null, null, null, null])
    expect(weeks.flat().filter(Boolean)).toHaveLength(30)
  })
  it('shows the month before the end and the end month, and steps months', () => {
    expect(model.monthsFor(range('2026-10-22', '2026-11-04'))).toEqual(['2026-10', '2026-11'])
    expect(model.monthsFor(range('2026-01-02', '2026-01-05'))).toEqual(['2025-12', '2026-01'])
    expect(model.addMonths('2026-12', 1)).toBe('2027-01')
    expect(model.monthName('2026-11')).toBe('November 2026')
  })
})

describe('labels', () => {
  it('reads a range in words', () => {
    expect(model.label(range('2026-10-22', '2026-11-04'))).toBe('2026-10-22 → 11-04 · 14 days')
    expect(model.label(range('2026-11-04', '2026-11-04'))).toBe('2026-11-04 · 1 day')
    expect(model.label(range('2026-12-30', '2027-01-02'))).toBe('2026-12-30 → 2027-01-02 · 4 days')
  })
  it('falls back to the raw values when a date is invalid', () => {
    expect(model.label(range('2026-02-30', '2026-03-01'))).toBe('2026-02-30 → 2026-03-01')
    expect(model.label(range('2026-10-30', '2026-10-27'))).toBe('2026-10-30 → 2026-10-27')
  })
})
