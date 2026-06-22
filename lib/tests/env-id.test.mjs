import { describe, it, expect } from 'vitest'
import { envIdFromUrl } from '../env-id.mjs'

describe('envIdFromUrl', () => {
  it('returns the first host label of a full URL', () => {
    expect(envIdFromUrl('https://tec-l-1183620.labs.microstrategy.com/MicroStrategy'))
      .toBe('tec-l-1183620')
  })

  it('handles a bare host without scheme', () => {
    expect(envIdFromUrl('tec-l-1183620.labs.microstrategy.com')).toBe('tec-l-1183620')
  })

  it('returns the whole host when there is a single label', () => {
    expect(envIdFromUrl('http://localhost:8080/app')).toBe('localhost')
  })

  it('lowercases the label', () => {
    expect(envIdFromUrl('https://TEC-L-9.example.com')).toBe('tec-l-9')
  })

  it('throws on empty or non-string input', () => {
    expect(() => envIdFromUrl('')).toThrow(/url/)
    expect(() => envIdFromUrl(null)).toThrow(/url/)
    expect(() => envIdFromUrl(42)).toThrow(/url/)
  })
})
