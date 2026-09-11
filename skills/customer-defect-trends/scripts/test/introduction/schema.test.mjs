import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import {
  INTRODUCTION_DECISIONS,
  INTRODUCTION_SCHEMA_VERSION,
  introductionStampPath,
  validateIntroduction,
} from '../../lib/introduction/schema.mjs'

const validIntroduction = (overrides = {}) => ({
  schemaVersion: INTRODUCTION_SCHEMA_VERSION,
  key: 'BCFR-1234',
  release: '25.12',
  introducedByFeature: 'BCIN-157',
  decision: 'in-cohort',
  gist: 'RCA gist plus why this Feature’s change matches.',
  ...overrides,
})

describe('validateIntroduction', () => {
  it('accepts a valid in-cohort object', () => {
    expect(validateIntroduction(validIntroduction())).toEqual(validIntroduction())
  })

  it('accepts not-in-cohort with introducedByFeature: null', () => {
    const value = validIntroduction({ decision: 'not-in-cohort', introducedByFeature: null })
    expect(validateIntroduction(value)).toEqual(value)
  })

  it('accepts unresolved with introducedByFeature: null', () => {
    const value = validIntroduction({ decision: 'unresolved', introducedByFeature: null })
    expect(validateIntroduction(value)).toEqual(value)
  })

  it('rejects in-cohort with null feature', () => {
    expect(() => validateIntroduction(validIntroduction({ introducedByFeature: null }))).toThrow(
      /introducedByFeature/,
    )
  })

  it('rejects not-in-cohort with a feature key', () => {
    expect(() =>
      validateIntroduction(validIntroduction({ decision: 'not-in-cohort' })),
    ).toThrow(/introducedByFeature/)
  })

  it('rejects bad schemaVersion', () => {
    expect(() => validateIntroduction(validIntroduction({ schemaVersion: 'nope' }))).toThrow(
      /schemaVersion/,
    )
  })

  it('rejects bad key', () => {
    expect(() => validateIntroduction(validIntroduction({ key: 'bcfr-1234' }))).toThrow(/key/)
  })

  it('rejects bad release', () => {
    expect(() => validateIntroduction(validIntroduction({ release: 'foo' }))).toThrow(/release/)
  })

  it('rejects empty gist', () => {
    expect(() => validateIntroduction(validIntroduction({ gist: '' }))).toThrow(/gist/)
  })

  it('rejects extra key summary', () => {
    expect(() => validateIntroduction(validIntroduction({ summary: 'secret' }))).toThrow(/summary/)
  })

  it('rejects forbidden hasServiceNowCase', () => {
    expect(() =>
      validateIntroduction(validIntroduction({ hasServiceNowCase: true })),
    ).toThrow(/hasServiceNowCase/)
  })
})

describe('INTRODUCTION_DECISIONS', () => {
  it('is the frozen in-cohort set', () => {
    expect([...INTRODUCTION_DECISIONS]).toEqual(['in-cohort', 'not-in-cohort', 'unresolved'])
    expect(Object.isFrozen(INTRODUCTION_DECISIONS)).toBe(true)
  })
})

describe('introductionStampPath', () => {
  it('joins cohorts/25.12/introductions/BCFR-1234.json', () => {
    expect(introductionStampPath('/published', '25.12', 'BCFR-1234')).toBe(
      join('/published', 'cohorts', '25.12', 'introductions', 'BCFR-1234.json'),
    )
  })

  it('throws on unsafe key', () => {
    expect(() => introductionStampPath('/published', '25.12', '../BCFR-1234')).toThrow(/unsafe/)
  })
})
