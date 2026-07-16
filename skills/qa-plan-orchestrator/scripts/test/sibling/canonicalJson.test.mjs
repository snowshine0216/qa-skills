import { describe, it, expect } from 'vitest'
import { canonicalize, sha256Hex } from '../../lib/sibling/canonicalJson.mjs'

describe('canonicalize', () => {
  it('sorts object keys by UTF-16 code unit, independent of insertion order', () => {
    const a = canonicalize({ b: 1, a: 2 })
    const b = canonicalize({ a: 2, b: 1 })
    expect(a).toBe(b)
    expect(a).toBe('{"a":2,"b":1}')
  })

  it('produces no insignificant whitespace', () => {
    expect(canonicalize({ a: 1, b: [1, 2, 3] })).toBe('{"a":1,"b":[1,2,3]}')
  })

  it('preserves array element order', () => {
    expect(canonicalize([3, 1, 2])).toBe('[3,1,2]')
  })

  it('canonicalizes nested objects and arrays recursively, sorting only object keys', () => {
    const value = { z: [{ y: 1, x: 2 }, 'str'], a: { d: 4, c: 3 } }
    expect(canonicalize(value)).toBe('{"a":{"c":3,"d":4},"z":[{"x":2,"y":1},"str"]}')
  })

  it('is stable (idempotent output) on a profile-shaped object regardless of key order', () => {
    const profileA = {
      current_key: 'BCIN-8171',
      phrases: ['object browser', 'objects information'],
      distinctive_tokens: ['browser', 'information'],
      surface_tokens: ['library-report'],
      generic_tokens: ['ability', 'display'],
      child_phrases: [],
    }
    const profileB = {
      child_phrases: [],
      generic_tokens: ['ability', 'display'],
      surface_tokens: ['library-report'],
      distinctive_tokens: ['browser', 'information'],
      phrases: ['object browser', 'objects information'],
      current_key: 'BCIN-8171',
    }
    expect(canonicalize(profileA)).toBe(canonicalize(profileB))
  })

  it('escapes strings per JSON string-escaping rules', () => {
    expect(canonicalize('quote"back\\slash\nnewline')).toBe('"quote\\"back\\\\slash\\nnewline"')
  })

  it('serializes null, true, and false literally', () => {
    expect(canonicalize(null)).toBe('null')
    expect(canonicalize(true)).toBe('true')
    expect(canonicalize(false)).toBe('false')
  })

  it('rejects non-finite numbers (NaN, Infinity)', () => {
    expect(() => canonicalize(NaN)).toThrow()
    expect(() => canonicalize(Infinity)).toThrow()
    expect(() => canonicalize(-Infinity)).toThrow()
    expect(() => canonicalize({ a: NaN })).toThrow()
  })

  it('does not mutate its input value', () => {
    const value = { b: 1, a: [3, 2, 1] }
    const snapshot = JSON.parse(JSON.stringify(value))
    canonicalize(value)
    expect(value).toEqual(snapshot)
  })
})

describe('sha256Hex', () => {
  it('matches the known SHA-256("abc") test vector', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })

  it('is deterministic for identical input', () => {
    expect(sha256Hex('hello world')).toBe(sha256Hex('hello world'))
  })

  it('differs for different input', () => {
    expect(sha256Hex('a')).not.toBe(sha256Hex('b'))
  })

  it('returns a 64-character lowercase hex string', () => {
    const digest = sha256Hex('anything')
    expect(digest).toMatch(/^[0-9a-f]{64}$/)
  })
})
