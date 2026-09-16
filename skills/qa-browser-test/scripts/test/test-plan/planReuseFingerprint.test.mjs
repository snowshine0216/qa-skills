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
  scopeExpression: 'all',
  objectsSeedDigest: 'bb'.repeat(32),
  operatorAmendmentDigest: 'cc'.repeat(32),
  envBuildIdentity: { env: 'ORD', build: '1.0' },
  coverageContractVersion: 2,
  manifestSchemaVersion: 2,
}

describe('fingerprintPayload', () => {
  it('normalizes empty scope to all and emits stable key order without mutating the input', () => {
    const envBuildIdentity = { env: 'ORD' }
    const payload = fingerprintPayload({ ...BASE, scopeExpression: '  ', envBuildIdentity })
    expect(payload.scope_expression).toBe('all')
    expect(Object.keys(payload)).toEqual([
      'coverage_contract_version',
      'env_build_identity',
      'manifest_schema_version',
      'objects_seed_digest',
      'operator_amendment_digest',
      'plan_sha256',
      'scope_expression',
    ])
    expect(envBuildIdentity).toEqual({ env: 'ORD' })
  })
})

describe('fingerprintSha256', () => {
  it('matches for identical payloads and differs when plan bytes change', () => {
    const left = fingerprintPayload(BASE)
    const right = fingerprintPayload({ ...BASE, scopeExpression: 'all' })
    expect(fingerprintSha256(left)).toBe(fingerprintSha256(right))
    expect(fingerprintSha256(left)).toBe(
      createHash('sha256').update(canonicalLeanJson(left)).digest('hex'),
    )
    const drifted = fingerprintPayload({ ...BASE, planSha256: hashPlanBytes('other plan') })
    expect(fingerprintSha256(drifted)).not.toBe(fingerprintSha256(left))
  })

  it('differs when scope_expression changes even if plan_sha256 is identical', () => {
    const samePlan = fingerprintPayload(BASE)
    const scoped = fingerprintPayload({ ...BASE, scopeExpression: 'priority:P0' })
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
    expect(sourceIsInvalidated({
      run: { invalidated: false }, task: { status_note: 'Stage 8 complete' }, extraMarkerNames: ['notes.md'],
    })).toBe(false)
  })

  it('sourceIsInvalidated is true for the Stage 4 object marker, task.status invalidated, INVALIDATED.md / MOVED.md markers, an invalidated- dir name and a hand-renamed minted run, and false for migrated legacy-* and fixture names', () => {
    const marker = {
      at: '2026-09-16T10:00:00.000Z',
      reason: 'fixture revised',
      sha256: 'ab'.repeat(32),
      reason_file: 'reason.md',
    }
    expect(sourceIsInvalidated({
      run: { invalidated: marker }, task: { status: 'completed' }, extraMarkerNames: [],
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: {}, task: { status: 'invalidated' }, extraMarkerNames: [],
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: {}, task: {}, extraMarkerNames: ['INVALIDATED.md'],
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: null, task: null, extraMarkerNames: ['MOVED.md', 'context'],
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: {}, task: {}, extraMarkerNames: [],
      layout: { dirName: 'invalidated-review-20260910T004319Z-395414fb', underRuns: false },
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: { strategy_test_run_dir: '/x/runs/20260910T023603Z-b2889212/strategy-test/BCIN-9446' },
      task: { status: 'completed' }, extraMarkerNames: [],
      layout: { dirName: 'strategy-test', underRuns: true },
    })).toBe(true)
    expect(sourceIsInvalidated({
      run: {}, task: { status: 'completed' }, extraMarkerNames: ['task.json'],
      layout: { dirName: '20260910T104540Z-3bf060bd', underRuns: true },
    })).toBe(false)
    expect(sourceIsInvalidated({
      run: {}, task: {}, extraMarkerNames: [],
      layout: { dirName: 'plan-reuse-Ab12', underRuns: false },
    })).toBe(false)
    expect(sourceIsInvalidated({
      run: { strategy_test_run_dir: 'output/strategy-test/runs/BCDA-8653' },
      task: { status: 'completed' }, extraMarkerNames: [],
      layout: { dirName: 'legacy-BCDA-8653', underRuns: true },
    })).toBe(false)
    expect(sourceIsInvalidated({
      run: { strategy_test_run_dir: '/f/runs/run-1/strategy-test/BCIN-9446' },
      task: { status: 'completed' }, extraMarkerNames: [],
      layout: { dirName: 'run-1', underRuns: true },
    })).toBe(false)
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

  it('skips with fingerprint_mismatch when scope_expression differs under the same plan bytes', () => {
    const dest = fingerprintSha256(fingerprintPayload({ ...BASE, scopeExpression: 'priority:P0' }))
    expect(decidePlanReuse({
      flagPresent: true, sourceInvalidated: false, sourceFingerprint: match, destFingerprint: dest,
    })).toEqual({ reuse: false, skipped_reason: 'fingerprint_mismatch' })
  })
})
