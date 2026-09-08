import { describe, expect, it } from 'vitest'
import {
  AUTHORIZATION_SCHEMA_VERSION,
  COHORTS,
  OPERATING_BUDGET,
  QUALIFIABLE_FIELDS,
  REVIEW_EVENT_SCHEMA_VERSION,
  REVIEW_OUTCOMES,
} from '../../lib/review/schema.mjs'

describe('review schema', () => {
  it('freezes event, authorization, field, cohort, and operating-cycle constants', () => {
    expect(REVIEW_EVENT_SCHEMA_VERSION).toBe('customer-defect-trends-review-event/v1')
    expect(AUTHORIZATION_SCHEMA_VERSION).toBe('customer-defect-trends-authorization/v1')
    expect(QUALIFIABLE_FIELDS).toEqual(['deliverySurface', 'capability', 'rca'])
    expect(COHORTS).toEqual(['alignment', 'calibration', 'audit'])
    expect(OPERATING_BUDGET).toEqual({ random: 8, exceptions: 8, impact: 4 })
    expect(REVIEW_OUTCOMES).toEqual(['accept', 'correct', 'unresolved', 'positive-unchanged'])
    expect(Object.isFrozen(QUALIFIABLE_FIELDS)).toBe(true)
    expect(Object.isFrozen(COHORTS)).toBe(true)
    expect(Object.isFrozen(OPERATING_BUDGET)).toBe(true)
  })
})
