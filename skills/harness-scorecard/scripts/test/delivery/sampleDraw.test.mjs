// "Check a sample" draw (SPEC-feature-delivery §5.3, §13 answer 3, T7). Pure: (attributions, seed) → sample.
// Up to 5 features at random from those with ≥ 1 attribution, seeded so the same seed gives the same
// sample, and every attribution of the drawn features (R2 and customer), one per (defect, feature) pair.
import { describe, expect, it } from 'vitest'
import { drawSample, releaseAttributions, sampleLine, SAMPLE_SIZE } from '../../lib/delivery/sampleDraw.mjs'
import { ATTRIBUTION_ROWS } from '../metrics/delivery/attributionFixtures.mjs'

const attribution = (featureKey, defectKey, method = 'jira', metric = 'customer.by-feature') => ({ defectKey, featureKey, metric, method, reason: `why ${defectKey}` })
const MANY = Array.from({ length: 8 }, (_, i) => `BCIN-${100 + i}`).flatMap((f, i) => [attribution(f, `BCVE-${i}0`), attribution(f, `BCVE-${i}1`, 'causation')])

describe('releaseAttributions: every R2 and customer attribution of the release', () => {
  it('by feature, then defect; a pair both R2 and customer attribute is kept once (as R2); not-mapped defects are not attributions', () => {
    expect(releaseAttributions(ATTRIBUTION_ROWS, '26.12').map((a) => [a.featureKey, a.defectKey, a.metric, a.method])).toEqual([
      ['BCIN-6000', 'BCIN-6160', 'regression.after-delivery', 'jira'],
      ['BCIN-6000', 'BCIN-9003', 'regression.after-delivery', 'causation'],
      ['BCIN-6000', 'BCIN-9005', 'customer.by-feature', 'causation'],
      ['BCIN-6000', 'BCVE-10283', 'customer.by-feature', 'causation'],
      ['BCIN-6001', 'BCIN-9004', 'customer.by-feature', 'jira'],
    ])
  })

  it('each one keeps the reason the owner judges', () => {
    const [first] = releaseAttributions(ATTRIBUTION_ROWS, '26.12')
    expect(first.reason).toBe("parent in BCIN-6000's family · created 2026-10-25, after delivery 2026-10-20")
  })
})

describe('drawSample', () => {
  it('fewer than 5 features with an attribution: all of them, with all their attributions', () => {
    const draw = drawSample({ attributions: releaseAttributions(ATTRIBUTION_ROWS, '26.12'), seed: 7 })
    expect(draw.features).toEqual(['BCIN-6000', 'BCIN-6001'])
    expect(draw.attributions).toHaveLength(5)
  })

  it('more than 5: exactly 5 distinct features, each with every one of its attributions', () => {
    const draw = drawSample({ attributions: MANY, seed: 123456789 })
    expect(SAMPLE_SIZE).toBe(5)
    expect(new Set(draw.features).size).toBe(5)
    expect(draw.attributions).toHaveLength(10)
    expect(draw.attributions.every((a) => draw.features.includes(a.featureKey))).toBe(true)
  })

  it('the same seed gives the same sample whatever the input order; another seed may differ', () => {
    const a = drawSample({ attributions: MANY, seed: 42 })
    const b = drawSample({ attributions: [...MANY].reverse(), seed: 42 })
    expect(b).toEqual(a)
    const seeds = [1, 2, 3, 4, 5].map((seed) => drawSample({ attributions: MANY, seed }).features.join())
    expect(new Set(seeds).size).toBeGreaterThan(1)
  })

  it('never mutates its input; no attribution gives an empty sample', () => {
    const input = Object.freeze(MANY.map((a) => Object.freeze(a)))
    expect(() => drawSample({ attributions: input, seed: 9 })).not.toThrow()
    expect(drawSample({ attributions: [], seed: 9 })).toEqual({ features: [], attributions: [] })
  })
})

describe('sampleLine: the stored line', () => {
  it('{ at, release, seed, features, attributions: [{ defectKey, featureKey, metric, method, reason }] }', () => {
    const draw = drawSample({ attributions: releaseAttributions(ATTRIBUTION_ROWS, '26.12'), seed: 7 })
    const line = sampleLine({ release: '26.12', seed: 7, draw, at: '2026-11-24T09:00:00.000Z' })
    expect(line).toMatchObject({ at: '2026-11-24T09:00:00.000Z', release: '26.12', seed: 7, features: ['BCIN-6000', 'BCIN-6001'] })
    expect(line.attributions[0]).toEqual({ defectKey: 'BCIN-6160', featureKey: 'BCIN-6000', metric: 'regression.after-delivery', method: 'jira', reason: "parent in BCIN-6000's family · created 2026-10-25, after delivery 2026-10-20" })
  })
})
