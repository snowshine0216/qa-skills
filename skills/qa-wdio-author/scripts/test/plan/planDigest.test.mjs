import { describe, it, expect } from 'vitest'
import { planDigest } from '../../lib/plan/planDigest.mjs'

describe('planDigest', () => {
  it('hashes NIST FIPS 180-2 "abc" as lowercase sha256', () => {
    expect(planDigest('abc')).toBe(
      'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })

  it('hashes the empty string to the well-known empty digest', () => {
    expect(planDigest('')).toBe(
      'sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })

  it('does not strip a trailing newline (no canonicalization)', () => {
    expect(planDigest('hello')).toBe(
      'sha256:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    )
    expect(planDigest('hello\n')).toBe(
      'sha256:5891b5b522d5df086d0ff0b110fbd9d21bb4fc7163af34d08286a2e846f6be03',
    )
  })
})
