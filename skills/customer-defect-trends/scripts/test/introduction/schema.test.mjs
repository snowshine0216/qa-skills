import { describe, expect, it } from 'vitest'
import { join } from 'node:path'
import {
  INTRODUCTION_DECISIONS,
  INTRODUCTION_SCHEMA_VERSION,
  SOURCE_KINDS,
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
  source: null,
  ...overrides,
})

const otherSource = (overrides = {}) => ({
  kind: 'other',
  id: 'operator-note',
  release: null,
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

  it('normalizes omitted source to null without mutating the input', () => {
    const { source: _ignored, ...value } = validIntroduction()
    const result = validateIntroduction(value)
    expect(result).toEqual({ ...value, source: null })
    expect(result).not.toBe(value)
    expect(value).not.toHaveProperty('source')
  })

  it('accepts source: null', () => {
    const value = validIntroduction({ source: null })
    expect(validateIntroduction(value)).toEqual(value)
  })

  it('accepts a feature source on a not-in-cohort stamp', () => {
    const value = validIntroduction({
      decision: 'not-in-cohort',
      introducedByFeature: null,
      source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
    })
    expect(validateIntroduction(value)).toEqual(value)
    expect(value.introducedByFeature).toBeNull()
  })

  it('accepts a defect source with a DE-number id', () => {
    const value = validIntroduction({
      decision: 'not-in-cohort',
      introducedByFeature: null,
      source: { kind: 'defect', id: 'DE328107', release: '25.06' },
    })
    expect(validateIntroduction(value)).toEqual(value)
  })

  it('accepts a Jira defect id as kind defect', () => {
    const value = validIntroduction({
      decision: 'not-in-cohort',
      introducedByFeature: null,
      source: { kind: 'defect', id: 'BCIN-7558', release: '25.06' },
    })
    expect(validateIntroduction(value)).toEqual(value)
  })

  it('accepts kind other with a path-safe id and null release', () => {
    const value = validIntroduction({
      decision: 'not-in-cohort',
      introducedByFeature: null,
      source: otherSource(),
    })
    expect(validateIntroduction(value)).toEqual(value)
  })

  it('rejects a source kind outside feature|defect|other', () => {
    expect(() =>
      validateIntroduction(validIntroduction({ source: otherSource({ kind: 'regression' }) })),
    ).toThrow(/kind/)
  })

  it('rejects a feature id that is not a Jira key', () => {
    expect(() =>
      validateIntroduction(
        validIntroduction({ source: { kind: 'feature', id: 'DE328107', release: '25.11' } }),
      ),
    ).toThrow(/id/)
  })

  it('rejects a defect id that is neither a Jira key nor a DE-number', () => {
    expect(() =>
      validateIntroduction(
        validIntroduction({ source: { kind: 'defect', id: 'not-a-key', release: '25.06' } }),
      ),
    ).toThrow(/id/)
  })

  it('rejects source extra keys and forbidden record keys', () => {
    expect(() =>
      validateIntroduction(validIntroduction({ source: otherSource({ extra: true }) })),
    ).toThrow(/extra/)
    expect(() =>
      validateIntroduction(validIntroduction({ source: otherSource({ summary: 'secret' }) })),
    ).toThrow(/summary/)
  })

  it('rejects an unsafe other id containing / or ..', () => {
    expect(() =>
      validateIntroduction(validIntroduction({ source: otherSource({ id: 'foo/bar' }) })),
    ).toThrow(/unsafe/)
    expect(() =>
      validateIntroduction(validIntroduction({ source: otherSource({ id: 'foo..bar' }) })),
    ).toThrow(/unsafe/)
  })

  it('still requires introducedByFeature for in-cohort when source is set', () => {
    expect(() =>
      validateIntroduction(
        validIntroduction({
          introducedByFeature: null,
          source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
        }),
      ),
    ).toThrow(/introducedByFeature/)
  })

  it('still requires introducedByFeature null for not-in-cohort when source is set', () => {
    expect(() =>
      validateIntroduction(
        validIntroduction({
          decision: 'not-in-cohort',
          source: { kind: 'feature', id: 'BCIN-9122', release: '25.11' },
        }),
      ),
    ).toThrow(/introducedByFeature/)
  })
})

describe('INTRODUCTION_DECISIONS', () => {
  it('is the frozen in-cohort set', () => {
    expect([...INTRODUCTION_DECISIONS]).toEqual(['in-cohort', 'not-in-cohort', 'unresolved'])
    expect(Object.isFrozen(INTRODUCTION_DECISIONS)).toBe(true)
  })
})

describe('SOURCE_KINDS', () => {
  it('is the frozen feature-defect-other set', () => {
    expect([...SOURCE_KINDS]).toEqual(['feature', 'defect', 'other'])
    expect(Object.isFrozen(SOURCE_KINDS)).toBe(true)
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
