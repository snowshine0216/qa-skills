import { describe, expect, it } from 'vitest'
import {
  classifyLegacyProvenance,
  importLegacyField,
} from '../../lib/migration/provenance.mjs'

describe('classifyLegacyProvenance', () => {
  it('maps acceptedAt to legacy-accepted', () => {
    expect(classifyLegacyProvenance({ acceptedAt: '2026-08-01T00:00:00.000Z' }))
      .toBe('legacy-accepted')
  })

  it('maps a draft without acceptedAt to legacy-draft', () => {
    expect(classifyLegacyProvenance({ draft: { rcaClass: 'missed-test' } }))
      .toBe('legacy-draft')
  })

  it('maps neither acceptedAt nor draft to unknown-origin', () => {
    expect(classifyLegacyProvenance({})).toBe('unknown-origin')
    expect(classifyLegacyProvenance()).toBe('unknown-origin')
  })

  it('does not mutate the input', () => {
    const input = Object.freeze({ acceptedAt: '2026-08-01T00:00:00.000Z', draft: { rcaClass: 'missed-test' } })
    expect(classifyLegacyProvenance(input)).toBe('legacy-accepted')
    expect(input.draft).toEqual({ rcaClass: 'missed-test' })
  })
})

describe('importLegacyField', () => {
  it('nulls confidence, reviewer, planVersion, and evidenceDigest even when invented', () => {
    const input = {
      value: 'missed-test',
      provenance: 'legacy-accepted',
      confidence: 0.99,
      reviewer: 'invented-clerk',
      planVersion: 'plan/v9',
      evidenceDigest: 'deadbeef',
    }
    expect(importLegacyField(input)).toEqual({
      value: 'missed-test',
      provenance: 'legacy-accepted',
      confidence: null,
      reviewer: null,
      planVersion: null,
      evidenceDigest: null,
    })
  })

  it('does not mutate the input', () => {
    const input = Object.freeze({
      value: 'Library',
      provenance: 'unknown-origin',
      confidence: 1,
      reviewer: 'nope',
      planVersion: 'v1',
      evidenceDigest: 'hash',
    })
    const imported = importLegacyField(input)
    expect(imported.confidence).toBeNull()
    expect(imported.reviewer).toBeNull()
    expect(input.confidence).toBe(1)
    expect(input.reviewer).toBe('nope')
    expect(input.evidenceDigest).toBe('hash')
  })
})
