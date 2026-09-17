import { describe, expect, it } from 'vitest'
import {
  ANALYTICS_SCHEMA_VERSION,
  CALCULATION_VERSION,
  FAMILY_SCHEMA_VERSION,
  MATRIX_SCHEMA_VERSION,
  METRIC_DEFINITION_VERSION,
  METRIC_IDS,
  METRIC_STATUSES,
} from '../../lib/analytics/schema.mjs'

describe('analytics schema versions', () => {
  it('pins analytics schema versions', () => {
    expect(ANALYTICS_SCHEMA_VERSION).toBe('customer-defect-trends-analytics/v1')
    expect(METRIC_DEFINITION_VERSION).toBe('customer-defect-trends-metric/v3')
    expect(CALCULATION_VERSION).toBe('customer-defect-trends-calculation/v2')
    expect(FAMILY_SCHEMA_VERSION).toBe('customer-defect-trends-defect-family/v1')
    expect(MATRIX_SCHEMA_VERSION).toBe('customer-defect-trends-validation-matrix/v1')
  })

  it('freezes METRIC_IDS including customer-first-discovery-share and test-customer-defect-ratio', () => {
    expect(Object.isFrozen(METRIC_IDS)).toBe(true)
    expect(METRIC_IDS).toContain('customer-first-discovery-share')
    expect(METRIC_IDS).toContain('test-customer-defect-ratio')
    expect(METRIC_IDS).toEqual([
      'released-change-volume',
      'delivered-code-churn',
      'development-activity-churn',
      'relative-delivered-churn',
      'change-spread',
      'late-change-share',
      'repeated-modification-share',
      'behavioral-plan-coverage',
      'applicable-execution-coverage',
      'applicable-pass-coverage',
      'changed-code-coverage',
      'change-revalidation-completeness',
      'confirmed-test-detection-yield',
      'test-infrastructure-failure-share',
      'test-customer-defect-ratio',
      'observed-escape-share',
      'customer-first-discovery-share',
      'known-before-release-escape-share',
      'changes-with-observed-escapes',
      'customer-defect-burden-per-100-changes',
      'exposure-normalized-incident-rate',
      'time-to-first-observed-customer-escape',
      'proven-introduction-share',
      'direct-rework',
    ])
    expect(() => {
      METRIC_IDS.push('invented-metric')
    }).toThrow()
  })

  it('freezes METRIC_STATUSES', () => {
    expect(Object.isFrozen(METRIC_STATUSES)).toBe(true)
    expect(METRIC_STATUSES).toEqual([
      'computed',
      'withheld',
      'not-estimable',
      'deferred',
      'uncertified',
    ])
    expect(() => {
      METRIC_STATUSES.push('guessed')
    }).toThrow()
  })
})
