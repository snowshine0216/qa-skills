import { describe, expect, it } from 'vitest'
import { parseBuildNumber } from '../../lib/series/buildNumber.mjs'

describe('parseBuildNumber', () => {
  it('maps MicroStrategy ONE June 2025 to calendar 25.07', () => {
    expect(parseBuildNumber('MicroStrategy ONE June 2025')).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '25.07',
    })
  })

  it('wraps December to the next year .01', () => {
    expect(parseBuildNumber('MicroStrategy ONE December 2025')).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '26.01',
    })
  })

  it('maps January 2025 to 25.02', () => {
    expect(parseBuildNumber('MicroStrategy ONE January 2025')).toEqual({
      product: 'MicroStrategy ONE',
      calendar: '25.02',
    })
  })

  it.each([
    ['11.4.1200.01506'],
    ['2021 Update 12'],
    [''],
    [null],
  ])('returns empty calendar for %j', (value) => {
    expect(parseBuildNumber(value)).toEqual({ product: null, calendar: '' })
  })

  it('pads MM to two digits', () => {
    expect(parseBuildNumber('MicroStrategy ONE June 2025').calendar).toBe('25.07')
    expect(parseBuildNumber('MicroStrategy ONE June 2025').calendar).not.toBe('25.7')
  })

  it('does not mutate the input', () => {
    const input = Object.freeze({ value: 'MicroStrategy ONE June 2025' })
    const snapshot = { ...input }
    parseBuildNumber(input.value)
    expect({ ...input }).toEqual(snapshot)
    expect(input.value).toBe('MicroStrategy ONE June 2025')
  })
})
