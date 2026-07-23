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

  // Finding: rejected[] was top-level-allowlisted but its entries were never
  // shape/secret-validated — a producer bug or a hostile writer could smuggle
  // raw errors, HTTP bodies, cookies, or tokens through rejected[] straight
  // into knowledge/raw/. This is the exact bypass payload from the finding.
  describe('rejected[] trust boundary (bypass fix)', () => {
    it('rejects the unvalidated-rejected bypass payload (raw_error/http_body via rejected[])', () => {
      const result = validateFeedbackEvidence({
        probes: [],
        rejected: [{ raw_error: 'Bearer sk-live-abcdef1234567890', http_body: '<html>' }],
      })
      expect(result.ok).toBe(false)
      expect(result.sanitized).toBeNull()
      expect(result.errors.some((e) => /forbidden field|secret/i.test(e))).toBe(true)
    })

    it('accepts the honest producer rejection shape { probe_id, failures[] }', () => {
      const result = validateFeedbackEvidence({
        generated_at: '2026-07-23T04:00:00.000Z',
        records: [],
        rejected: [{ probe_id: 'probe_0a1b2c3d', failures: ['surface is required', 'status must be one of verified/unverified/unsupported'] }],
      })
      expect(result.ok).toBe(true)
      expect(result.sanitized.rejected).toEqual([
        { probe_id: 'probe_0a1b2c3d', failures: ['surface is required', 'status must be one of verified/unverified/unsupported'] },
      ])
    })

    it('rejects a rejected[] entry with a non-canonical probe_id', () => {
      const result = validateFeedbackEvidence({ rejected: [{ probe_id: 'not-a-probe-id', failures: ['x'] }] })
      expect(result.ok).toBe(false)
      expect(result.errors.some((e) => /probe_id is not a canonical/i.test(e))).toBe(true)
    })

    it('rejects a rejected[] entry whose failures is not an array of strings', () => {
      const result = validateFeedbackEvidence({ rejected: [{ probe_id: 'probe_0a1b2c3d', failures: 'x' }] })
      expect(result.ok).toBe(false)
      expect(result.errors.some((e) => /failures must be an array of strings/i.test(e))).toBe(true)
    })

    it('secret-scans failure strings inside rejected[] entries', () => {
      const result = validateFeedbackEvidence({
        rejected: [{ probe_id: 'probe_0a1b2c3d', failures: ['Bearer abc123token'] }],
      })
      expect(result.ok).toBe(false)
      expect(result.errors.some((e) => /secret/i.test(e))).toBe(true)
    })
  })

  // Finding: generated_at had no type check at all.
  describe('generated_at type check', () => {
    it('rejects a non-string generated_at', () => {
      const result = validateFeedbackEvidence({ generated_at: 12345, records: [] })
      expect(result.ok).toBe(false)
      expect(result.errors.some((e) => /generated_at/i.test(e))).toBe(true)
    })

    it('rejects an unparseable generated_at string', () => {
      const result = validateFeedbackEvidence({ generated_at: 'not-a-timestamp', records: [] })
      expect(result.ok).toBe(false)
      expect(result.errors.some((e) => /generated_at/i.test(e))).toBe(true)
    })
  })
})
