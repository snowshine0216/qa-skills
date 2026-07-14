import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import {
  canonicalJson,
  sha256Hex,
  validateDispatchReceipt,
  executionIdentity,
  identityDigest,
  identitiesEqual,
} from '../lib/judgeDispatchReceipt.mjs'

function realSha256(input) {
  return createHash('sha256').update(input).digest('hex')
}

function buildManifestBytes() {
  return canonicalJson({ requests: [{ request_id: 'recall-main' }] })
}

function buildReceipt({ manifestBytes, requests }) {
  return {
    schema_version: 1,
    manifest_sha256: sha256Hex(manifestBytes),
    requests,
  }
}

const ROW = { provider_route: 'anthropic:direct', resolved_model_id: 'claude-sonnet-5', inference_settings: { temperature: 0 } }

describe('canonicalJson', () => {
  it('sorts object keys recursively', () => {
    const a = canonicalJson({ b: 1, a: { d: 2, c: 3 } })
    const b = canonicalJson({ a: { c: 3, d: 2 }, b: 1 })
    expect(a).toBe(b)
    expect(a).toBe('{"a":{"c":3,"d":2},"b":1}')
  })

  it('preserves array order', () => {
    expect(canonicalJson({ a: [3, 1, 2] })).toBe('{"a":[3,1,2]}')
  })

  it('emits no insignificant whitespace', () => {
    expect(canonicalJson({ a: 1, b: [1, 2] })).not.toMatch(/\s/)
  })
})

describe('sha256Hex', () => {
  it('matches node crypto sha256 hex digest for a string', () => {
    expect(sha256Hex('hello world')).toBe(realSha256('hello world'))
  })

  it('is lowercase hex', () => {
    expect(sha256Hex('abc')).toMatch(/^[0-9a-f]{64}$/)
  })
})

describe('validateDispatchReceipt — schema_version', () => {
  it('accepts schema_version 1', () => {
    const manifestBytes = buildManifestBytes()
    const receipt = buildReceipt({ manifestBytes, requests: [{ request_id: 'recall-main', ...ROW }] })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds: ['recall-main'] })
    expect(result.valid).toBe(true)
    expect(result.errors).toEqual([])
  })

  it('rejects a missing or wrong schema_version', () => {
    const manifestBytes = buildManifestBytes()
    const receipt = { ...buildReceipt({ manifestBytes, requests: [{ request_id: 'recall-main', ...ROW }] }), schema_version: 2 }
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds: ['recall-main'] })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('schema_version'))).toBe(true)
  })
})

describe('validateDispatchReceipt — manifest digest', () => {
  it('is valid when manifest_sha256 matches the exact manifest bytes', () => {
    const manifestBytes = buildManifestBytes()
    const receipt = buildReceipt({ manifestBytes, requests: [{ request_id: 'recall-main', ...ROW }] })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds: ['recall-main'] })
    expect(result.valid).toBe(true)
    expect(receipt.manifest_sha256).toBe(realSha256(manifestBytes))
  })

  it('is a contract error when the manifest digest does not match the actual manifest bytes', () => {
    const manifestBytes = buildManifestBytes()
    const receipt = buildReceipt({ manifestBytes, requests: [{ request_id: 'recall-main', ...ROW }] })
    const tamperedManifestBytes = canonicalJson({ requests: [{ request_id: 'recall-main-TAMPERED' }] })
    const result = validateDispatchReceipt(receipt, { manifestBytes: tamperedManifestBytes, expectedRequestIds: ['recall-main'] })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('manifest_sha256'))).toBe(true)
  })
})

describe('validateDispatchReceipt — one row per expected request id', () => {
  const manifestBytes = buildManifestBytes()
  const expectedRequestIds = ['trial-1-feature', 'trial-1-rule3']

  it('is valid with exactly one row per expected id', () => {
    const receipt = buildReceipt({
      manifestBytes,
      requests: [
        { request_id: 'trial-1-feature', ...ROW },
        { request_id: 'trial-1-rule3', ...ROW },
      ],
    })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(true)
    expect(Object.keys(result.rowsById).sort()).toEqual(['trial-1-feature', 'trial-1-rule3'])
  })

  it('errors on a missing expected id', () => {
    const receipt = buildReceipt({ manifestBytes, requests: [{ request_id: 'trial-1-feature', ...ROW }] })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('trial-1-rule3'))).toBe(true)
  })

  it('errors on an unknown id not present in expectedRequestIds', () => {
    const receipt = buildReceipt({
      manifestBytes,
      requests: [
        { request_id: 'trial-1-feature', ...ROW },
        { request_id: 'trial-1-rule3', ...ROW },
        { request_id: 'trial-1-UNKNOWN', ...ROW },
      ],
    })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('trial-1-UNKNOWN'))).toBe(true)
  })

  it('errors on a duplicate request id', () => {
    const receipt = buildReceipt({
      manifestBytes,
      requests: [
        { request_id: 'trial-1-feature', ...ROW },
        { request_id: 'trial-1-feature', ...ROW },
        { request_id: 'trial-1-rule3', ...ROW },
      ],
    })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.toLowerCase().includes('duplicate'))).toBe(true)
  })
})

describe('validateDispatchReceipt — provider_route and resolved_model_id', () => {
  const manifestBytes = buildManifestBytes()
  const expectedRequestIds = ['recall-main']

  it('errors when provider_route is empty', () => {
    const receipt = buildReceipt({
      manifestBytes,
      requests: [{ request_id: 'recall-main', ...ROW, provider_route: '' }],
    })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('provider_route'))).toBe(true)
  })

  it('errors when resolved_model_id is absent', () => {
    const { resolved_model_id, ...rest } = ROW
    const receipt = buildReceipt({
      manifestBytes,
      requests: [{ request_id: 'recall-main', ...rest }],
    })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('resolved_model_id'))).toBe(true)
  })
})

describe('validateDispatchReceipt — inference_settings', () => {
  const manifestBytes = buildManifestBytes()
  const expectedRequestIds = ['recall-main']

  it('accepts an empty object as valid inference_settings', () => {
    const receipt = buildReceipt({
      manifestBytes,
      requests: [{ request_id: 'recall-main', ...ROW, inference_settings: {} }],
    })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(true)
  })

  it('errors when inference_settings is not an object', () => {
    const receipt = buildReceipt({
      manifestBytes,
      requests: [{ request_id: 'recall-main', ...ROW, inference_settings: 'not-an-object' }],
    })
    const result = validateDispatchReceipt(receipt, { manifestBytes, expectedRequestIds })
    expect(result.valid).toBe(false)
    expect(result.errors.some((e) => e.includes('inference_settings'))).toBe(true)
  })
})

describe('validateDispatchReceipt — error accumulation without throwing', () => {
  it('returns readable rowsById even for an invalid receipt with multiple problems', () => {
    const manifestBytes = buildManifestBytes()
    const malformedReceipt = {
      schema_version: 3,
      manifest_sha256: 'not-a-real-digest',
      requests: [
        { request_id: 'recall-main', provider_route: '', resolved_model_id: 'claude-sonnet-5', inference_settings: {} },
        { request_id: 'recall-main', ...ROW },
        'not-an-object',
        { provider_route: 'x', resolved_model_id: 'y', inference_settings: {} },
      ],
    }
    expect(() =>
      validateDispatchReceipt(malformedReceipt, { manifestBytes, expectedRequestIds: ['recall-main'] })
    ).not.toThrow()

    const result = validateDispatchReceipt(malformedReceipt, { manifestBytes, expectedRequestIds: ['recall-main'] })
    expect(result.valid).toBe(false)
    expect(result.errors.length).toBeGreaterThan(1)
    expect(result.rowsById['recall-main']).toBeTruthy()
    expect(result.rowsById['recall-main'].provider_route).toBe('')
  })

  it('does not throw on a completely malformed receipt (null/non-object)', () => {
    const manifestBytes = buildManifestBytes()
    expect(() => validateDispatchReceipt(null, { manifestBytes, expectedRequestIds: ['recall-main'] })).not.toThrow()
    expect(() => validateDispatchReceipt(undefined, { manifestBytes, expectedRequestIds: ['recall-main'] })).not.toThrow()
    expect(() => validateDispatchReceipt('garbage', { manifestBytes, expectedRequestIds: ['recall-main'] })).not.toThrow()

    const result = validateDispatchReceipt(null, { manifestBytes, expectedRequestIds: ['recall-main'] })
    expect(result.valid).toBe(false)
    expect(result.rowsById).toEqual({})
  })
})

describe('executionIdentity', () => {
  it('has exactly provider_route, resolved_model_id, and inference_settings', () => {
    const identity = executionIdentity(ROW)
    expect(Object.keys(identity).sort()).toEqual(['inference_settings', 'provider_route', 'resolved_model_id'])
    expect(identity.provider_route).toBe(ROW.provider_route)
    expect(identity.resolved_model_id).toBe(ROW.resolved_model_id)
    expect(identity.inference_settings).toEqual(ROW.inference_settings)
  })

  it('recursively canonicalizes inference_settings key order', () => {
    const rowA = { ...ROW, inference_settings: { b: 1, a: { y: 2, x: 1 } } }
    const rowB = { ...ROW, inference_settings: { a: { x: 1, y: 2 }, b: 1 } }
    expect(canonicalJson(executionIdentity(rowA))).toBe(canonicalJson(executionIdentity(rowB)))
  })
})

describe('identityDigest / identitiesEqual', () => {
  it('is equal for rows with reordered inference_settings keys', () => {
    const rowA = { ...ROW, inference_settings: { temperature: 0, top_p: 1 } }
    const rowB = { ...ROW, inference_settings: { top_p: 1, temperature: 0 } }
    expect(identitiesEqual(rowA, rowB)).toBe(true)
    expect(identityDigest(rowA)).toBe(identityDigest(rowB))
  })

  it('is not equal when provider_route differs', () => {
    const rowA = { ...ROW }
    const rowB = { ...ROW, provider_route: 'anthropic:vertex' }
    expect(identitiesEqual(rowA, rowB)).toBe(false)
  })

  it('is not equal when resolved_model_id differs', () => {
    const rowA = { ...ROW }
    const rowB = { ...ROW, resolved_model_id: 'claude-opus-4' }
    expect(identitiesEqual(rowA, rowB)).toBe(false)
  })

  it('is not equal when a single inference_settings value differs', () => {
    const rowA = { ...ROW, inference_settings: { temperature: 0 } }
    const rowB = { ...ROW, inference_settings: { temperature: 0.2 } }
    expect(identitiesEqual(rowA, rowB)).toBe(false)
  })

  it('produces a lowercase hex sha256 digest', () => {
    expect(identityDigest(ROW)).toMatch(/^[0-9a-f]{64}$/)
  })
})
