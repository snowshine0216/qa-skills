import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { RCA_CLASSES } from '../../lib/record/schema.mjs'
import {
  ASSESSMENT_FIELDS,
  ASSESSMENT_SCHEMA_VERSION,
  DECISION_CONTEXT_SCHEMA_VERSION,
  DECISION_STATES,
  PERSISTED_ASSESSMENT_SCHEMA_VERSION,
  RCA_PRECEDENCE,
  TERMINAL_OUTCOMES,
  TESTING_GAP_SUBTYPES,
} from '../../lib/classification/schema.mjs'

describe('classification schema', () => {
  it('pins the assessment schema away from draft/v1', () => {
    expect(ASSESSMENT_SCHEMA_VERSION).toBe('customer-defect-trends-assessment/v1')
    expect(ASSESSMENT_SCHEMA_VERSION).not.toBe('customer-defect-trends-draft/v1')
    expect(ASSESSMENT_FIELDS).toEqual(['deliverySurface', 'capability', 'rca'])
    expect(Object.isFrozen(ASSESSMENT_FIELDS)).toBe(true)
  })

  it('keeps refresh-owned persisted context versioned separately from drafter v1', () => {
    expect(PERSISTED_ASSESSMENT_SCHEMA_VERSION).toBe('customer-defect-trends-assessment/v2')
    expect(DECISION_CONTEXT_SCHEMA_VERSION).toBe('customer-defect-trends-decision-context/v1')
    expect(PERSISTED_ASSESSMENT_SCHEMA_VERSION).not.toBe(ASSESSMENT_SCHEMA_VERSION)
  })

  it('reuses closed RCA classes and frozen precedence', () => {
    expect(RCA_PRECEDENCE).toEqual([
      'unsupported',
      'environment-bound',
      'upgrade-path',
      'spec-gap',
      'missed-test',
      'no-test',
      'process-gap',
    ])
    expect([...RCA_PRECEDENCE].toSorted()).toEqual([...RCA_CLASSES].toSorted())
    expect(Object.isFrozen(RCA_PRECEDENCE)).toBe(true)
  })

  it('keeps testing-gap subtypes orthogonal to primary RCA classes', () => {
    expect(TESTING_GAP_SUBTYPES).toEqual([
      'missed-test',
      'no-test',
      'exact-test-not-run',
      'assertion-unknown',
    ])
    expect(TESTING_GAP_SUBTYPES).toContain('exact-test-not-run')
    expect(RCA_CLASSES).not.toContain('exact-test-not-run')
    expect(RCA_CLASSES).not.toContain('assertion-unknown')
  })

  it('treats insufficient_evidence as a terminal outcome', () => {
    expect(TERMINAL_OUTCOMES).toEqual([
      'classified',
      'insufficient_evidence',
      'rejected',
      'abstained',
    ])
    expect(TERMINAL_OUTCOMES).toContain('insufficient_evidence')
    expect(DECISION_STATES).toContain('insufficient_evidence')
    expect(DECISION_STATES).toContain('auto_accepted')
    expect(Object.isFrozen(TERMINAL_OUTCOMES)).toBe(true)
    expect(Object.isFrozen(DECISION_STATES)).toBe(true)
  })

  it('matches config/rca-class.json precedence without assessment keys', () => {
    const configPath = join(
      dirname(fileURLToPath(import.meta.url)),
      '../../../config/rca-class.json',
    )
    const config = JSON.parse(readFileSync(configPath, 'utf8'))
    expect(config.precedence).toEqual([...RCA_PRECEDENCE])
    expect(JSON.stringify(config)).not.toMatch(/testingGapSubtype|sourceBundleDigest/)
  })
})
