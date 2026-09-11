import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import {
  decidePlanReuse,
  fingerprintPayload,
  fingerprintSha256,
  hashPlanBytes,
  sourceIsInvalidated,
} from '../../lib/test-plan/planReuseFingerprint.mjs'

const BASE = {
  planSha256: 'aa'.repeat(32),
  selectedIds: ['scenario-02', 'scenario-01'],
  objectsSeedDigest: 'bb'.repeat(32),
  operatorAmendmentDigest: 'cc'.repeat(32),
  envBuildIdentity: { env: 'ORD', build: '1.0' },
  coverageContractVersion: 2,
  manifestSchemaVersion: 2,
}

describe('fingerprintPayload', () => {
  it('sorts selectedIds and emits stable key order without mutating the input', () => {
    const selectedIds = ['b', 'a']
    const envBuildIdentity = { env: 'ORD' }
    const payload = fingerprintPayload({ ...BASE, selectedIds, envBuildIdentity })
    expect(payload.selected_ids).toEqual(['a', 'b'])
    expect(selectedIds).toEqual(['b', 'a'])
    expect(payload.selected_ids).not.toBe(selectedIds)
    expect(Object.keys(payload)).toEqual([
      'coverage_contract_version',
      'env_build_identity',
      'manifest_schema_version',
      'objects_seed_digest',
      'operator_amendment_digest',
      'plan_sha256',
      'selected_ids',
    ])
    expect(envBuildIdentity).toEqual({ env: 'ORD' })
  })
})

describe('fingerprintSha256', () => {
  it('matches for identical payloads and differs when plan bytes change', () => {
    const left = fingerprintPayload(BASE)
    const right = fingerprintPayload({ ...BASE, selectedIds: ['scenario-01', 'scenario-02'] })
    expect(fingerprintSha256(left)).toBe(fingerprintSha256(right))
    expect(fingerprintSha256(left)).toBe(
      createHash('sha256').update(canonicalLeanJson(left)).digest('hex'),
    )
    const drifted = fingerprintPayload({ ...BASE, planSha256: hashPlanBytes('other plan') })
    expect(fingerprintSha256(drifted)).not.toBe(fingerprintSha256(left))
  })

  it('differs when selected_ids change even if plan_sha256 is identical', () => {
    const samePlan = fingerprintPayload(BASE)
    const scoped = fingerprintPayload({ ...BASE, selectedIds: ['scenario-01'] })
    expect(samePlan.plan_sha256).toBe(scoped.plan_sha256)
    expect(fingerprintSha256(samePlan)).not.toBe(fingerprintSha256(scoped))
  })
})

describe('hashPlanBytes', () => {
  it('uses verifyPlanDigest\'s sha256(planBytes ?? \'\') pattern', () => {
    expect(hashPlanBytes('plan text')).toBe(
      createHash('sha256').update('plan text').digest('hex'),
    )
    expect(hashPlanBytes(null)).toBe(createHash('sha256').update('').digest('hex'))
  })
})

describe('sourceIsInvalidated', () => {
  it('is true when run.invalidated, task.invalidated, notes, or invalidated-review markers are present', () => {
    expect(sourceIsInvalidated({ run: { invalidated: true }, task: {}, extraMarkerNames: [] })).toBe(true)
    expect(sourceIsInvalidated({ run: {}, task: { invalidated: true }, extraMarkerNames: [] })).toBe(true)
    expect(sourceIsInvalidated({
      run: {}, task: { status_note: 'invalid / no value' }, extraMarkerNames: [],
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: { invalidated_reason: 'relocated predecessor' }, task: {}, extraMarkerNames: [],
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: {}, task: {}, extraMarkerNames: ['invalidated-review-20260910T004319Z-395414fb'],
    })).toBe(true)
    expect(sourceIsInvalidated({ run: {}, task: {}, extraMarkerNames: [] })).toBe(false)
    expect(sourceIsInvalidated({ run: { invalidated: false }, task: { status_note: '' }, extraMarkerNames: ['notes.md'] }))
      .toBe(false)
  })
})

describe('decidePlanReuse', () => {
  const match = fingerprintSha256(fingerprintPayload(BASE))

  it('reuses when the flag is present, the source is clean, and fingerprints match', () => {
    expect(decidePlanReuse({
      flagPresent: true, sourceInvalidated: false, sourceFingerprint: match, destFingerprint: match,
    })).toEqual({ reuse: true })
  })

  it('skips with flag_absent when the opt-in flag is omitted', () => {
    expect(decidePlanReuse({
      flagPresent: false, sourceInvalidated: false, sourceFingerprint: match, destFingerprint: match,
    })).toEqual({ reuse: false, skipped_reason: 'flag_absent' })
  })

  it('skips with source_invalidated even when fingerprints match', () => {
    expect(decidePlanReuse({
      flagPresent: true, sourceInvalidated: true, sourceFingerprint: match, destFingerprint: match,
    })).toEqual({ reuse: false, skipped_reason: 'source_invalidated' })
  })

  it('skips with fingerprint_mismatch on a plan-byte change', () => {
    const dest = fingerprintSha256(fingerprintPayload({ ...BASE, planSha256: hashPlanBytes('drifted') }))
    expect(decidePlanReuse({
      flagPresent: true, sourceInvalidated: false, sourceFingerprint: match, destFingerprint: dest,
    })).toEqual({ reuse: false, skipped_reason: 'fingerprint_mismatch' })
  })

  it('skips with fingerprint_mismatch when selected_ids differ under the same plan bytes', () => {
    const dest = fingerprintSha256(fingerprintPayload({ ...BASE, selectedIds: ['scenario-99'] }))
    expect(decidePlanReuse({
      flagPresent: true, sourceInvalidated: false, sourceFingerprint: match, destFingerprint: dest,
    })).toEqual({ reuse: false, skipped_reason: 'fingerprint_mismatch' })
  })
})
