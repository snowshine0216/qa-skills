import { describe, it, expect } from 'vitest'
import { redactPasswords } from '../../lib/run-context/debugLog.mjs'

describe('debugLog.redactPasswords', () => {
  it('redacts each password occurrence with ***', () => {
    const result = redactPasswords('visit https://lib/ as alice using secret-abc-123', ['secret-abc-123'])
    expect(result).toBe('visit https://lib/ as alice using ***')
  })

  it('handles multiple password values in the same input', () => {
    const result = redactPasswords('user=alice pass=secret-abc-123 dbpass=another-long-pw', ['secret-abc-123', 'another-long-pw'])
    expect(result).toBe('user=alice pass=*** dbpass=***')
  })

  it('returns non-string values unchanged', () => {
    expect(redactPasswords(42, ['anything'])).toBe(42)
    expect(redactPasswords(null, ['anything'])).toBe(null)
    expect(redactPasswords({ k: 'v' }, ['anything'])).toEqual({ k: 'v' })
  })

  it('returns the input unchanged when no passwords supplied', () => {
    expect(redactPasswords('nothing-to-redact', [])).toBe('nothing-to-redact')
  })

  it('ignores short passwords to avoid false-positive redaction of unrelated substrings', () => {
    // A 2-char test password like "12" would otherwise blank every "12" in URLs/timestamps.
    const input = 'url=https://lib.com:12345/foo?ts=2026-04-18T11:12:13Z user=alice'
    const result = redactPasswords(input, ['12', 'ab', 'p'])
    expect(result).toBe(input)
  })

  it('still redacts passwords at or above the minimum length', () => {
    const result = redactPasswords('token=abcd1234', ['abcd1234'])
    expect(result).toBe('token=***')
  })

  it('ignores falsy passwords (empty string, undefined)', () => {
    expect(redactPasswords('keep-this', ['', undefined, null])).toBe('keep-this')
  })
})
