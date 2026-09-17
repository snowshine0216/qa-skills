import { describe, expect, it } from 'vitest'
import {
  buildMetricScope,
  validateAnalyticsInput,
} from '../../lib/analytics/inputContract.mjs'
import { METRIC_DEFINITION_VERSION } from '../../lib/analytics/schema.mjs'
import { AS_OF, WINDOW_DAYS } from './fixtures/cohorts.mjs'

const CHANGE_ID = 'chg-conflict-1'
const SCHEMA = 'customer-defect-trends-analytics-input/v1'
const HEX = /^[a-f0-9]{64}$/

const ARTIFACT_LIBRARY = Object.freeze({
  product: 'Library',
  component: 'dossier',
  artifact: Object.freeze({ id: 'lib-dossier-25.11', digest: 'aa'.repeat(32) }),
})
const ARTIFACT_WORKSTATION = Object.freeze({
  product: 'Workstation',
  component: 'engine',
  artifact: Object.freeze({ id: 'ws-engine-25.08', digest: 'bb'.repeat(32) }),
})
const WINDOW_DELIVERY = Object.freeze({
  days: WINDOW_DAYS,
  asOf: AS_OF,
  timeAnchor: 'artifact-delivery',
})
const WINDOW_DEPLOYMENT = Object.freeze({
  days: WINDOW_DAYS,
  asOf: '2026-08-15T00:00:00.000Z',
  timeAnchor: 'customer-deployment',
})
const SURFACE_POLICY = Object.freeze({ kind: 'explicit-membership' })
const SURFACE_MEMBERSHIPS = Object.freeze([
  Object.freeze({ surface: 'web', memberIds: Object.freeze([CHANGE_ID]) }),
])

function changeRow(fields) {
  return {
    changeId: CHANGE_ID,
    deliveredAt: '2026-01-15T00:00:00.000Z',
    observedThrough: null,
    outcomeSourcesComplete: true,
    attribution: 'none',
    ...fields,
  }
}

function mixedInput() {
  return {
    schemaVersion: SCHEMA,
    requestedRatio: 'test-customer-defect-ratio',
    definitionVersion: METRIC_DEFINITION_VERSION,
    populationPolicy: 'confirmed-defect-families',
    productScope: [ARTIFACT_LIBRARY, ARTIFACT_WORKSTATION],
    windowAnchors: [WINDOW_DELIVERY, WINDOW_DEPLOYMENT],
    window: { ...WINDOW_DELIVERY, mature: true },
    timeAnchor: WINDOW_DELIVERY.timeAnchor,
    surfacePolicy: SURFACE_POLICY,
    surfaceMemberships: SURFACE_MEMBERSHIPS,
    census: { changes: [changeRow({ loc: 10 }), changeRow({ loc: 99 })] },
  }
}

function scopedInput({ product, release, windowAnchor }) {
  return {
    schemaVersion: SCHEMA,
    definitionVersion: METRIC_DEFINITION_VERSION,
    populationPolicy: 'confirmed-defect-families',
    productScope: product,
    release,
    windowAnchors: [windowAnchor],
    window: { ...windowAnchor, mature: true },
    timeAnchor: windowAnchor.timeAnchor,
    surfacePolicy: SURFACE_POLICY,
    surfaceMemberships: SURFACE_MEMBERSHIPS,
  }
}

describe('analytics input contract', () => {
  it('mixed product window and duplicate identities cannot certify metric scope', () => {
    const input = mixedInput()
    const before = JSON.stringify(input)
    const validated = validateAnalyticsInput(input)
    expect(JSON.stringify(input)).toBe(before)
    expect(validated.exclusions).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: 'scope', reason: 'mixed-product-artifact' }),
      expect.objectContaining({ kind: 'scope', reason: 'mixed-window-anchor' }),
      expect.objectContaining({
        kind: 'maturity',
        reason: 'missing-observedThrough',
        ids: [CHANGE_ID],
      }),
    ]))
    expect(validated.missingRequirements).toEqual(expect.arrayContaining([
      expect.objectContaining({
        reason: 'conflict',
        identity: CHANGE_ID,
        fieldPath: 'census.changes',
      }),
    ]))
    expect(validated.input.eligibleScope).toBeNull()
    expect(validated.input.scopeDigest).toMatch(HEX)
    const scope = buildMetricScope(input)
    expect(scope.eligible).toBe(false)
    expect(scope.scopeDigest).toBe(validated.input.scopeDigest)
    expect(buildMetricScope(scopedInput({
      product: ARTIFACT_LIBRARY, release: '25.11', windowAnchor: WINDOW_DELIVERY,
    })).scopeDigest).toBe(buildMetricScope(scopedInput({
      product: ARTIFACT_LIBRARY, release: '25.08', windowAnchor: WINDOW_DELIVERY,
    })).scopeDigest)
    expect(buildMetricScope(scopedInput({
      product: ARTIFACT_LIBRARY, release: '25.11', windowAnchor: WINDOW_DELIVERY,
    })).scopeDigest).not.toBe(buildMetricScope(scopedInput({
      product: ARTIFACT_WORKSTATION, release: '25.11', windowAnchor: WINDOW_DELIVERY,
    })).scopeDigest)
  })
})
