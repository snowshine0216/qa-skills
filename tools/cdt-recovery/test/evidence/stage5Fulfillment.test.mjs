import { describe, expect, test } from 'vitest'
import { completeStage5FulfillmentFixture } from '../../scripts/lib/evidence/stage5FulfillmentFixture.mjs'

function readFrom(artifacts) {
  return (path) => {
    const row = artifacts.get(path)
    if (!row) throw new Error(`missing ${path}`)
    return row.bytes
  }
}

function codes(result) {
  return (result.issues ?? []).map((row) => row.code)
}

describe('stage 5 fulfillment', () => {
  test('Stage5 fulfillment rejects missing metric source attempt and mismatched population', async () => {
    const { validateStage5Fulfillment } = await import('../../scripts/lib/evidence/stage5Fulfillment.mjs')
    const complete = completeStage5FulfillmentFixture()
    const accepted = validateStage5Fulfillment({ fulfillment: complete.fulfillment, readArtifact: readFrom(complete.artifacts) })
    expect(accepted.valid).toBe(true)
    expect(accepted.issues).toEqual([])
    expect(complete.fulfillment.fulfillmentRows).toHaveLength(72)

    const missingMetric = structuredClone(complete.fulfillment)
    missingMetric.fulfillmentRows = missingMetric.fulfillmentRows.filter((row) => row.metricId !== 'direct-rework' || row.release !== '25.08')
    expect(codes(validateStage5Fulfillment({ fulfillment: missingMetric, readArtifact: readFrom(complete.artifacts) }))).toContain('MISSING_METRIC')

    const duplicate = structuredClone(complete.fulfillment)
    duplicate.fulfillmentRows = [...duplicate.fulfillmentRows, duplicate.fulfillmentRows[0]]
    expect(codes(validateStage5Fulfillment({ fulfillment: duplicate, readArtifact: readFrom(complete.artifacts) }))).toContain('DUPLICATE_METRIC')

    const tampered = structuredClone(complete.fulfillment)
    tampered.fulfillmentRows = tampered.fulfillmentRows.map((row, index) => index === 0
      ? { ...row, fieldSourceDigests: { census: 'bb'.repeat(32) } } : row)
    expect(codes(validateStage5Fulfillment({ fulfillment: tampered, readArtifact: readFrom(complete.artifacts) }))).toContain('TAMPERED_SOURCE_DIGEST')

    const invented = structuredClone(complete.fulfillment)
    invented.fulfillmentRows = invented.fulfillmentRows.map((row, index) => index === 1
      ? { ...row, memberships: { ...row.memberships, denominatorIds: ['invented-denom'] } } : row)
    expect(codes(validateStage5Fulfillment({ fulfillment: invented, readArtifact: readFrom(complete.artifacts) }))).toContain('INVENTED_DENOMINATOR')

    const unattempted = structuredClone(complete.fulfillment)
    unattempted.fulfillmentRows = unattempted.fulfillmentRows.map((row) => row.metricId === 'released-change-volume' && row.release === '25.12'
      ? { ...row, readiness: { status: 'not-attempted', reason: 'not-attempted' }, sourceAttempts: [{ ...row.sourceAttempts[0], status: 'not-attempted' }] }
      : row)
    expect(codes(validateStage5Fulfillment({ fulfillment: unattempted, readArtifact: readFrom(complete.artifacts) }))).toContain('MANDATORY_NOT_ATTEMPTED')

    const unavailable = structuredClone(complete.fulfillment)
    unavailable.fulfillmentRows = unavailable.fulfillmentRows.map((row) => row.metricId === 'exposure-normalized-incident-rate' && row.release === '25.11'
      ? { ...row, readiness: { status: 'unavailable-after-search', reason: 'no-results-in-complete-scope' }, sourceAttempts: [{ ...row.sourceAttempts[0], status: 'not-found-in-scope' }] }
      : row)
    unavailable.limitations = []
    expect(codes(validateStage5Fulfillment({ fulfillment: unavailable, readArtifact: readFrom(complete.artifacts) }))).toContain('UNACCEPTED_UNAVAILABLE_LIMIT')

    const deferred = complete.fulfillment.fulfillmentRows.filter((row) => row.metricId === 'customer-first-discovery-share')
    expect(deferred).toHaveLength(3)
    expect(deferred.every((row) => row.status === 'deferred')).toBe(true)

    const mismatched = structuredClone(complete.fulfillment)
    mismatched.comparisons = mismatched.comparisons.map((row) => row.familyId === 'hermetic-eligible'
      ? { ...row, cells: { ...row.cells, n11: { ids: ['wrong-id'] } } } : row)
    expect(codes(validateStage5Fulfillment({ fulfillment: mismatched, readArtifact: readFrom(complete.artifacts) }))).toContain('MISMATCHED_POPULATION')

    const ineligible = complete.fulfillment.comparisons.find((row) => row.familyId === 'release-incompatible')
    expect(ineligible.uncertainty.eligibility).toEqual({ status: 'not-evaluable', reason: 'inference-not-eligible' })
  })
})
