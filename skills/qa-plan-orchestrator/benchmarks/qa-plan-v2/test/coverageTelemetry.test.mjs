import { describe, it, expect } from 'vitest'
import { validateTelemetry, sanitizeToTelemetry } from '../lib/coverageTelemetry.mjs'

const SPINE_IDS = ['object-type-rows', 'object-type-columns', 'hierarchical-subtotal', 'xfunc-basic']
const SHA_A = 'a'.repeat(64)
const SHA_B = 'b'.repeat(64)

function validTelemetry(overrides = {}) {
  return {
    schema_version: 1,
    feature_id: 'BCIN-8337',
    source_spine_sha256: SHA_A,
    source_score_sha256: SHA_B,
    categories: [
      { dimension_id: 'object-type-rows', total_count: 4, deterministic_covered_count: 3, unresolved_count: 1 },
      { dimension_id: 'object-type-columns', total_count: 2, deterministic_covered_count: 2, unresolved_count: 0 },
    ],
    unmapped: { total_count: 1, deterministic_covered_count: 0, unresolved_count: 1 },
    ...overrides,
  }
}

describe('validateTelemetry — accepts the exact allowlisted schema', () => {
  it('accepts a well-formed telemetry object', () => {
    const result = validateTelemetry(validTelemetry(), { spineDimensionIds: SPINE_IDS })
    expect(result).toEqual({ valid: true, errors: [] })
  })

  it('accepts zero categories with only an unmapped bucket', () => {
    const result = validateTelemetry(validTelemetry({ categories: [] }), { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(true)
  })
})

describe('validateTelemetry — rejects free-form and judge-derived fields', () => {
  it('rejects an extra top-level field (e.g. a label)', () => {
    const telemetry = { ...validTelemetry(), notes: 'looks fine to me' }
    const result = validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('must have exactly keys'))).toBe(true)
  })

  it('rejects a judge-derived count field on a category row', () => {
    const telemetry = validTelemetry({
      categories: [{ dimension_id: 'object-type-rows', total_count: 1, deterministic_covered_count: 1, unresolved_count: 0, judge_covered_count: 1 }],
    })
    const result = validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(false)
  })

  it('rejects example/evidence strings on a category row', () => {
    const telemetry = validTelemetry({
      categories: [{ dimension_id: 'object-type-rows', total_count: 1, deterministic_covered_count: 1, unresolved_count: 0, evidence: 'leaf 12' }],
    })
    const result = validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(false)
  })

  it('rejects a values/examples field on unmapped', () => {
    const telemetry = validTelemetry({ unmapped: { total_count: 0, deterministic_covered_count: 0, unresolved_count: 0, examples: [] } })
    const result = validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(false)
  })
})

describe('validateTelemetry — dimension id policy', () => {
  it('rejects an arbitrary category name not in the source-backed spine', () => {
    const telemetry = validTelemetry({
      categories: [{ dimension_id: 'made-up-category', total_count: 1, deterministic_covered_count: 1, unresolved_count: 0 }],
    })
    const result = validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('not a source-backed spine dimension id'))).toBe(true)
  })

  it('rejects duplicate dimension ids', () => {
    const telemetry = validTelemetry({
      categories: [
        { dimension_id: 'object-type-rows', total_count: 1, deterministic_covered_count: 1, unresolved_count: 0 },
        { dimension_id: 'object-type-rows', total_count: 1, deterministic_covered_count: 0, unresolved_count: 1 },
      ],
    })
    const result = validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('duplicate dimension id'))).toBe(true)
  })
})

describe('validateTelemetry — count policy', () => {
  it('rejects a negative count', () => {
    const telemetry = validTelemetry({
      categories: [{ dimension_id: 'object-type-rows', total_count: -1, deterministic_covered_count: 0, unresolved_count: 0 }],
    })
    expect(validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS }).valid).toBe(false)
  })

  it('rejects a non-integer count', () => {
    const telemetry = validTelemetry({
      categories: [{ dimension_id: 'object-type-rows', total_count: 1.5, deterministic_covered_count: 1, unresolved_count: 0.5 }],
    })
    expect(validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS }).valid).toBe(false)
  })

  it('rejects a row-level reconciliation error (covered + unresolved != total)', () => {
    const telemetry = validTelemetry({
      categories: [{ dimension_id: 'object-type-rows', total_count: 5, deterministic_covered_count: 1, unresolved_count: 1 }],
    })
    const result = validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('must equal total_count'))).toBe(true)
  })

  it('rejects an unmapped-bucket reconciliation error', () => {
    const telemetry = validTelemetry({ unmapped: { total_count: 3, deterministic_covered_count: 1, unresolved_count: 1 } })
    expect(validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS }).valid).toBe(false)
  })

  it('rejects when categories + unmapped totals do not reconcile against the golden total', () => {
    const result = validateTelemetry(validTelemetry(), { spineDimensionIds: SPINE_IDS, expectedTotalCount: 96 })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('expectedTotalCount'))).toBe(true)
  })

  it('accepts when categories + unmapped totals reconcile against the golden total', () => {
    // categories: 4 + 2 = 6, unmapped: 1 -> 7
    const result = validateTelemetry(validTelemetry(), { spineDimensionIds: SPINE_IDS, expectedTotalCount: 7 })
    expect(result.valid).toBe(true)
  })
})

describe('validateTelemetry — structural policy', () => {
  it('rejects schema_version other than 1', () => {
    expect(validateTelemetry(validTelemetry({ schema_version: 2 }), { spineDimensionIds: SPINE_IDS }).valid).toBe(false)
  })

  it('rejects a non-lowercase-hex source_spine_sha256', () => {
    expect(validateTelemetry(validTelemetry({ source_spine_sha256: 'A'.repeat(64) }), { spineDimensionIds: SPINE_IDS }).valid).toBe(false)
  })

  it('rejects an empty feature_id', () => {
    expect(validateTelemetry(validTelemetry({ feature_id: '' }), { spineDimensionIds: SPINE_IDS }).valid).toBe(false)
  })

  it('rejects categories that is not an array', () => {
    expect(validateTelemetry(validTelemetry({ categories: 'nope' }), { spineDimensionIds: SPINE_IDS }).valid).toBe(false)
  })
})

describe('sanitizeToTelemetry — deterministic-lane-only mapping', () => {
  it('maps only to exact spine dimension ids and buckets the rest as unmapped', () => {
    const leaves = [
      { dimension_id: 'object-type-rows', deterministic_covered: true },
      { dimension_id: 'object-type-rows', deterministic_covered: false },
      { dimension_id: 'object-type-columns', deterministic_covered: true },
      { dimension_id: 'not-a-spine-id', deterministic_covered: true },
      { deterministic_covered: false }, // no dimension_id at all
    ]
    const telemetry = sanitizeToTelemetry(leaves, {
      spineDimensionIds: SPINE_IDS,
      feature_id: 'BCIN-8337',
      source_spine_sha256: SHA_A,
      source_score_sha256: SHA_B,
    })

    expect(telemetry.categories).toEqual([
      { dimension_id: 'object-type-columns', total_count: 1, deterministic_covered_count: 1, unresolved_count: 0 },
      { dimension_id: 'object-type-rows', total_count: 2, deterministic_covered_count: 1, unresolved_count: 1 },
    ])
    expect(telemetry.unmapped).toEqual({ total_count: 2, deterministic_covered_count: 1, unresolved_count: 1 })
  })

  it('produces output that always passes validateTelemetry against the same spine ids', () => {
    const leaves = [
      { dimension_id: 'object-type-rows', deterministic_covered: true },
      { dimension_id: 'xfunc-basic', deterministic_covered: false },
    ]
    const telemetry = sanitizeToTelemetry(leaves, {
      spineDimensionIds: SPINE_IDS,
      feature_id: 'BCIN-8337',
      source_spine_sha256: SHA_A,
      source_score_sha256: SHA_B,
    })
    expect(validateTelemetry(telemetry, { spineDimensionIds: SPINE_IDS })).toEqual({ valid: true, errors: [] })
  })

  it('strips labels, values, examples, evidence, and judge-derived fields from the input leaves', () => {
    const leaves = [
      {
        dimension_id: 'object-type-rows',
        deterministic_covered: true,
        label: 'Sort Rows > object type',
        value: 'attribute',
        example: 'Revenue by Region',
        evidence: ['leaf-12'],
        judge_verdict: 'covered',
        judge_covered_count: 1,
      },
    ]
    const telemetry = sanitizeToTelemetry(leaves, {
      spineDimensionIds: SPINE_IDS,
      feature_id: 'BCIN-8337',
      source_spine_sha256: SHA_A,
      source_score_sha256: SHA_B,
    })
    expect(Object.keys(telemetry.categories[0])).toEqual(['dimension_id', 'total_count', 'deterministic_covered_count', 'unresolved_count'])
    expect(JSON.stringify(telemetry)).not.toMatch(/label|value|example|evidence|judge/i)
  })

  it('is pure: does not mutate the input array and is order-independent', () => {
    const leaves = [
      { dimension_id: 'object-type-columns', deterministic_covered: true },
      { dimension_id: 'object-type-rows', deterministic_covered: true },
    ]
    const frozenLeaves = Object.freeze(leaves.map((l) => Object.freeze({ ...l })))
    const opts = { spineDimensionIds: SPINE_IDS, feature_id: 'BCIN-8337', source_spine_sha256: SHA_A, source_score_sha256: SHA_B }

    const forward = sanitizeToTelemetry(frozenLeaves, opts)
    const reversed = sanitizeToTelemetry([...frozenLeaves].reverse(), opts)

    expect(forward).toEqual(reversed)
    expect(frozenLeaves).toEqual([
      { dimension_id: 'object-type-columns', deterministic_covered: true },
      { dimension_id: 'object-type-rows', deterministic_covered: true },
    ])
  })

  it('handles an empty leaf array deterministically', () => {
    const telemetry = sanitizeToTelemetry([], {
      spineDimensionIds: SPINE_IDS,
      feature_id: 'BCIN-8337',
      source_spine_sha256: SHA_A,
      source_score_sha256: SHA_B,
    })
    expect(telemetry.categories).toEqual([])
    expect(telemetry.unmapped).toEqual({ total_count: 0, deterministic_covered_count: 0, unresolved_count: 0 })
  })
})
