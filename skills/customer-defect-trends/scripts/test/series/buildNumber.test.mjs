import { describe, expect, it } from 'vitest'
import { parseBuildNumber } from '../../lib/series/buildNumber.mjs'

const MONTHS = [
  ['January', '25.01'],
  ['February', '25.02'],
  ['March', '25.03'],
  ['April', '25.04'],
  ['May', '25.05'],
  ['June', '25.06'],
  ['July', '25.07'],
  ['August', '25.08'],
  ['September', '25.09'],
  ['October', '25.10'],
  ['November', '25.11'],
  ['December', '25.12'],
]

describe('parseBuildNumber', () => {
  it('CAL-01 maps all twelve months to the same named month', () => {
    for (const [month, calendar] of MONTHS) {
      expect(parseBuildNumber(`MicroStrategy ONE ${month} 2025`)).toEqual({
        product: 'MicroStrategy ONE',
        calendar,
      })
    }
  })

  it('CAL-02 does not advance the year at December', () => {
    expect(parseBuildNumber('MicroStrategy ONE December 2025')).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '25.12',
    })
    expect(parseBuildNumber('MicroStrategy ONE January 2026')).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '26.01',
    })
    expect(parseBuildNumber('MicroStrategy ONE December 2025').calendar).not.toBe('26.01')
  })

  it('maps mixed-case month names case-insensitively', () => {
    expect(parseBuildNumber('microstrategy one JUNE 2025')).toEqual({
      product: 'microstrategy one',
      calendar: '25.06',
    })
    expect(parseBuildNumber('MicroStrategy ONE january 2025').calendar).toBe('25.01')
  })

  it('trims surrounding whitespace before parsing', () => {
    expect(parseBuildNumber('  MicroStrategy ONE June 2025  ')).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '25.06',
    })
  })

  it('zero-pads MM to two digits', () => {
    expect(parseBuildNumber('MicroStrategy ONE January 2025').calendar).toBe('25.01')
    expect(parseBuildNumber('MicroStrategy ONE January 2025').calendar).not.toBe('25.1')
    expect(parseBuildNumber('MicroStrategy ONE June 2025').calendar).toBe('25.06')
    expect(parseBuildNumber('MicroStrategy ONE June 2025').calendar).not.toBe('25.6')
  })

  it.each([
    ['11.4.1200.01506'],
    ['2021 Update 12'],
    ['not a build'],
    [''],
    [null],
    [undefined],
  ])('returns empty calendar for unknown or missing %j', (value) => {
    expect(parseBuildNumber(value)).toEqual({ product: null, calendar: '' })
  })

  it('does not mutate the input', () => {
    const input = Object.freeze({ value: 'MicroStrategy ONE June 2025' })
    const snapshot = { ...input }
    parseBuildNumber(input.value)
    expect({ ...input }).toEqual(snapshot)
    expect(input.value).toBe('MicroStrategy ONE June 2025')
  })
})
