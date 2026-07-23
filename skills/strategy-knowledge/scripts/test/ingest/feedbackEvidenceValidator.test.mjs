// Task 8 Steps 5-6: typed, redacted feedback evidence — the ONLY runtime JSON
// strategy-knowledge ever ingests. Unrestricted runtime payloads (raw errors,
// HTTP bodies, screenshots, credentials, authenticated URLs, tokens, cookies)
// never enter the knowledge base; validation fails closed.
import { describe, it, expect } from 'vitest'
import { validateFeedbackEvidence } from '../../lib/ingest/feedbackEvidenceValidator.mjs'

const validRecord = () => ({
  probe_id: 'probe_0a1b2c3d',
  status: 'verified',
  observed_at: '2026-07-23T04:00:00.000Z',
  surface: 'Library-Report',
  route: 'browser',
  environment_alias: 'env-alias-1',
  build: '26.08.0100',
  result_ref: 'results/probe_0a1b2c3d.json',
  inventory_recorded: false,
})

describe('validateFeedbackEvidence', () => {
  it('accepts a sanitized producer document and returns a sanitized projection', () => {
    const doc = { generated_at: '2026-07-23T04:00:00.000Z', records: [validRecord()], rejected: [] }
    const result = validateFeedbackEvidence(doc)
    expect(result.ok).toBe(true)
    expect(result.errors).toEqual([])
    expect(result.sanitized.records).toHaveLength(1)
    expect(result.sanitized.records[0]).toEqual(validRecord())
  })

  it('accepts an empty probes document', () => {
    expect(validateFeedbackEvidence({ probes: [] }).ok).toBe(true)
  })

  it('rejects a non-object document', () => {
    for (const doc of [null, 'text', 42, ['x']]) {
      const result = validateFeedbackEvidence(doc)
      expect(result.ok).toBe(false)
      expect(result.sanitized).toBeNull()
    }
  })

  it('rejects unknown top-level keys as forbidden fields', () => {
    const result = validateFeedbackEvidence({ records: [], http_body: '<html>' })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /forbidden field/i.test(e))).toBe(true)
  })

  it('rejects entry fields outside the allowlist (raw errors never enter)', () => {
    const result = validateFeedbackEvidence({ records: [{ ...validRecord(), raw_error: 'boom' }] })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /forbidden field "raw_error"/i.test(e))).toBe(true)
  })

  it('rejects absolute, traversing, URL, and screenshot result refs', () => {
    for (const ref of ['/abs/path', '../escape.json', 'https://host/x', 'shots/failure.png']) {
      const result = validateFeedbackEvidence({ records: [{ ...validRecord(), result_ref: ref }] })
      expect(result.ok, `ref ${ref} must be rejected`).toBe(false)
      expect(result.errors.some((e) => /relative result_ref|screenshot/i.test(e))).toBe(true)
    }
  })

  it('rejects typed-field violations (probe id shape, status enum, timestamp, booleans)', () => {
    const bad = { ...validRecord(), probe_id: 'p1', status: 'passed', observed_at: 'yesterday?', inventory_recorded: 'yes' }
    const result = validateFeedbackEvidence({ records: [bad] })
    expect(result.ok).toBe(false)
    expect(result.errors.length).toBeGreaterThanOrEqual(4)
  })

  it('rejects secrets and credentialed values in any string field', () => {
    const result = validateFeedbackEvidence({
      records: [{ ...validRecord(), build: 'Bearer abc123token' }],
    })
    expect(result.ok).toBe(false)
    expect(result.errors.some((e) => /secret/i.test(e))).toBe(true)
  })

  it('rejects a raw internal host where an environment alias is required', () => {
    const result = validateFeedbackEvidence({
      records: [{ ...validRecord(), environment_alias: 'https://user:pass@10.23.33.67' }],
    })
    expect(result.ok).toBe(false)
  })

  it('sanitized is null whenever validation fails', () => {
    const result = validateFeedbackEvidence({ records: [{ ...validRecord(), raw_error: 'x' }] })
    expect(result.sanitized).toBeNull()
  })
})
