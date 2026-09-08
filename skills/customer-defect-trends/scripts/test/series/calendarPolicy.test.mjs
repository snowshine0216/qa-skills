import { describe, expect, it } from 'vitest'
import { parseBuildNumber } from '../../lib/series/buildNumber.mjs'
import {
  CURRENT_CALENDAR_POLICY,
  SAME_MONTH_CALENDAR_POLICY,
  SHIFTED_CALENDAR_POLICY,
  parseBuildNumberByPolicy,
} from '../../lib/series/calendarPolicy.mjs'

describe('calendar policy ids', () => {
  it('names the current same-month policy and the superseded shifted policy', () => {
    expect(SAME_MONTH_CALENDAR_POLICY).toBe('customer-defect-trends-calendar/same-month-v1')
    expect(SHIFTED_CALENDAR_POLICY).toBe('customer-defect-trends-calendar/shifted-v1')
    expect(CURRENT_CALENDAR_POLICY).toBe(SAME_MONTH_CALENDAR_POLICY)
  })
})

describe('parseBuildNumberByPolicy', () => {
  it('same-month-v1 matches parseBuildNumber and keeps the named month', () => {
    const raw = 'MicroStrategy ONE June 2025'
    expect(parseBuildNumberByPolicy(raw, SAME_MONTH_CALENDAR_POLICY)).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '25.06',
    })
    expect(parseBuildNumberByPolicy(raw, CURRENT_CALENDAR_POLICY)).toEqual(parseBuildNumber(raw))
    expect(parseBuildNumberByPolicy('MicroStrategy ONE December 2025', SAME_MONTH_CALENDAR_POLICY))
      .toEqual({ product: 'MicroStrategy ONE', calendar: '25.12' })
    expect(parseBuildNumberByPolicy('MicroStrategy ONE January 2026', SAME_MONTH_CALENDAR_POLICY))
      .toEqual({ product: 'MicroStrategy ONE', calendar: '26.01' })
  })

  it('shifted-v1 is the superseded next-month mapping for before/after diffs only', () => {
    expect(parseBuildNumberByPolicy('MicroStrategy ONE June 2025', SHIFTED_CALENDAR_POLICY)).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '25.07',
    })
    expect(parseBuildNumberByPolicy('MicroStrategy ONE December 2025', SHIFTED_CALENDAR_POLICY))
      .toEqual({ product: 'MicroStrategy ONE', calendar: '26.01' })
    expect(parseBuildNumberByPolicy('MicroStrategy ONE January 2025', SHIFTED_CALENDAR_POLICY))
      .toEqual({ product: 'MicroStrategy ONE', calendar: '25.02' })
  })

  it('never treats an already-derived YY.MM token as a named month', () => {
    expect(parseBuildNumberByPolicy('25.07', SAME_MONTH_CALENDAR_POLICY)).toEqual({
      product: null,
      calendar: '',
    })
    expect(parseBuildNumberByPolicy('25.07', SHIFTED_CALENDAR_POLICY)).toEqual({
      product: null,
      calendar: '',
    })
    expect(parseBuildNumberByPolicy('25.06', SAME_MONTH_CALENDAR_POLICY).calendar).toBe('')
  })

  it.each([
    ['11.4.1200.01506'],
    ['2021 Update 12'],
    [''],
    [null],
    [undefined],
  ])('returns empty calendar for invalid or missing %j under both policies', (value) => {
    expect(parseBuildNumberByPolicy(value, SAME_MONTH_CALENDAR_POLICY)).toEqual({
      product: null,
      calendar: '',
    })
    expect(parseBuildNumberByPolicy(value, SHIFTED_CALENDAR_POLICY)).toEqual({
      product: null,
      calendar: '',
    })
  })

  it('throws for an unknown policy id', () => {
    expect(() => parseBuildNumberByPolicy('MicroStrategy ONE June 2025', 'unknown-policy'))
      .toThrow(/unknown calendar policy/)
  })
})
