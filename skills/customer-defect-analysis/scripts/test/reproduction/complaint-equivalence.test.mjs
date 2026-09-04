import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  DIMENSION_IDS,
  OUTCOMES,
  V2_DIMENSION_IDS,
  VERDICTS,
  deriveEquivalenceOutcome,
  validateReproductionEquivalence,
} from '../../lib/reproduction/complaint-equivalence.mjs'

const FIXTURE = new URL('./fixtures/hilton-nearby-split.md', import.meta.url)
const FIXTURE_11479 = new URL('./fixtures/bcda-11479-nearby-split.md', import.meta.url)

function matchingDimensions() {
  return [
    dim('vizType', { observed: 'Iconic KPI with Date trend' }),
    dim('slots', { observed: 'Cost, Profit, Date trend' }),
    dim('filtersAndParameters', { observed: 'Customer-applied date range and hotel filters' }),
    dim('target', { observed: 'Information window for the Iconic KPI' }),
    dim('customerSymptom', { observed: 'Information window opens with no data' }),
  ]
}

function hiltonNearbySplitDimensions() {
  return [
    dim('vizType', { verdict: 'mismatch', observed: 'metric-only KPI' }),
    dim('slots', { verdict: 'mismatch', observed: 'Cost, Profit, empty trend' }),
    dim('filtersAndParameters', { observed: 'Customer-applied date range and hotel filters' }),
    dim('target', { observed: 'Information window for the Iconic KPI' }),
    dim('customerSymptom', { verdict: 'mismatch', observed: 'target-does-not-open: window never opens' }),
  ]
}

function dim(id, { verdict = 'match', observed, evidence = ['inhouse/repro.png'] } = {}) {
  return { id, loadBearing: true, verdict, observed, evidence }
}

function record(overrides = {}) {
  const dimensions = overrides.dimensions ?? matchingDimensions()
  return {
    schemaVersion: 1,
    comparedTo: 'customer-complaint-contract',
    dimensions,
    outcome: 'equivalent',
    ...overrides,
  }
}

describe('reproduction complaint equivalence', () => {
  it('names the five load-bearing dimensions and closed enums', () => {
    expect(DIMENSION_IDS).toEqual([
      'vizType', 'slots', 'filtersAndParameters', 'target', 'customerSymptom',
    ])
    expect(V2_DIMENSION_IDS).toEqual([
      ...DIMENSION_IDS, 'surface', 'objectKind',
    ])
    expect(VERDICTS).toEqual(['match', 'mismatch', 'unknown'])
    expect(OUTCOMES).toEqual(['equivalent', 'nearby-split', 'not-reproduced', 'blocked'])
  })

  it('derives equivalent when every load-bearing dimension matches', () => {
    expect(deriveEquivalenceOutcome(matchingDimensions())).toBe('equivalent')
    expect(validateReproductionEquivalence(record())).toEqual({ valid: true, errors: [] })
  })

  it('derives nearby-split for the Hilton metric-only control of a Date-trend contract', () => {
    const dimensions = hiltonNearbySplitDimensions()
    const nearby = record({ dimensions, outcome: 'nearby-split' })

    expect(deriveEquivalenceOutcome(dimensions)).toBe('nearby-split')
    expect(validateReproductionEquivalence(nearby)).toEqual({ valid: true, errors: [] })
  })

  it('rejects a persisted equivalent outcome when a load-bearing dimension mismatches', () => {
    const result = validateReproductionEquivalence(record({
      dimensions: hiltonNearbySplitDimensions(),
      outcome: 'equivalent',
    }))

    expect(result.valid).toBe(false)
    expect(result.errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/outcome must equal the derived equivalence outcome/),
    ]))
  })

  it('rejects a missing dimension, the wrong comparedTo, and a placeholder observed value', () => {
    const missing = record({ dimensions: matchingDimensions().slice(1) })
    const comparedTo = record({ comparedTo: 'operator-fixture' })
    const placeholder = record({
      dimensions: matchingDimensions().map((row) => (
        row.id === 'customerSymptom' ? { ...row, observed: 'TBD' } : row
      )),
    })
    const extra = record({ notes: 'operator commentary' })

    expect(validateReproductionEquivalence(missing).errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/dimensions must contain .* once/),
    ]))
    expect(validateReproductionEquivalence(comparedTo).errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/comparedTo must be customer-complaint-contract/),
    ]))
    expect(validateReproductionEquivalence(placeholder).errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/customerSymptom.observed must be a substantive observation/),
    ]))
    expect(validateReproductionEquivalence(extra).errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/extra or missing top-level keys/),
    ]))
  })

  it('derives blocked for load-bearing unknowns and not-reproduced when none are load-bearing', () => {
    const unknowns = matchingDimensions().map((row) => ({ ...row, verdict: 'unknown' }))
    expect(deriveEquivalenceOutcome(unknowns)).toBe('blocked')
    expect(deriveEquivalenceOutcome(matchingDimensions().map((row) => ({ ...row, loadBearing: false }))))
      .toBe('not-reproduced')
    expect(deriveEquivalenceOutcome([
      ...hiltonNearbySplitDimensions().slice(0, 1),
      ...unknowns.slice(1),
    ])).toBe('nearby-split')
  })

  it('projects the Hilton nearby-split dimensions in a readable fixture', () => {
    const markdown = readFileSync(FIXTURE, 'utf8')

    expect(markdown).toMatch(/nearby-split/)
    expect(markdown).toContain('vizType')
    expect(markdown).toContain('slots')
    expect(markdown).toContain('filtersAndParameters')
    expect(markdown).toContain('target')
    expect(markdown).toContain('customerSymptom')
    expect(markdown).toMatch(/target-opens-empty/)
    expect(markdown).toMatch(/target-does-not-open/)
    expect(markdown).toMatch(/Date trend/)
    expect(markdown).toMatch(/cannot start/)
  })

  it('derives equivalent when a v2 editor/grid observation matches all seven dimensions', () => {
    const dimensions = matchingV2Dimensions()
    expect(deriveEquivalenceOutcome(dimensions)).toBe('equivalent')
    expect(validateReproductionEquivalence(record({
      schemaVersion: 2, dimensions, outcome: 'equivalent',
    }))).toEqual({ valid: true, errors: [] })
  })

  it('derives nearby-split for 11479 consumption/field-group against an authoring/grid contract', () => {
    const dimensions = nearbySplit11479Dimensions()
    const nearby = record({ schemaVersion: 2, dimensions, outcome: 'nearby-split' })

    expect(deriveEquivalenceOutcome(dimensions)).toBe('nearby-split')
    expect(validateReproductionEquivalence(nearby)).toEqual({ valid: true, errors: [] })
  })

  it('rejects a v2 record that omits surface or objectKind', () => {
    const missing = record({
      schemaVersion: 2,
      dimensions: matchingDimensions(),
      outcome: 'equivalent',
    })

    expect(validateReproductionEquivalence(missing).errors).toEqual(expect.arrayContaining([
      expect.stringMatching(/dimensions must contain .*surface.*objectKind.* once/),
    ]))
  })

  it('projects the 11479 nearby-split dimensions in a readable fixture', () => {
    const markdown = readFileSync(FIXTURE_11479, 'utf8')

    expect(markdown).toMatch(/nearby-split/)
    expect(markdown).toMatch(/surface/)
    expect(markdown).toMatch(/authoring/)
    expect(markdown).toMatch(/consumption/)
    expect(markdown).toMatch(/objectKind/)
    expect(markdown).toMatch(/grid/)
    expect(markdown).toMatch(/field-group/)
    expect(markdown).toMatch(/cannot start/)
  })
})

function matchingV2Dimensions() {
  return [
    ...matchingDimensions(),
    dim('surface', { observed: 'authoring Transaction Conditions editor' }),
    dim('objectKind', { observed: 'transactional grid' }),
  ]
}

function nearbySplit11479Dimensions() {
  return [
    dim('vizType', { observed: 'Transactional grid in the Transaction Conditions editor' }),
    dim('slots', { observed: 'empty editor slots' }),
    dim('filtersAndParameters', { observed: 'Required Filter On lists only Advanced Expression' }),
    dim('target', { observed: 'Transaction Conditions configuration editor' }),
    dim('customerSymptom', { observed: 'Required Filter On lists only Advanced Expression; Disable lists grid columns' }),
    dim('surface', { verdict: 'mismatch', observed: 'consumption Presentation-mode Submit' }),
    dim('objectKind', { verdict: 'mismatch', observed: 'field-group Approval Comments' }),
  ]
}
