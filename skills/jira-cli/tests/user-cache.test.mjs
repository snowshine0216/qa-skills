import { describe, it, expect } from 'vitest'
import { resolveUserFromCache, writeUserToCache, isAccountId } from '../src/user-cache.mjs'

const NOW = 1700000000000
const TTL_MS = 24 * 60 * 60 * 1000

describe('resolveUserFromCache', () => {
  it('returns user when cache is fresh', () => {
    const cache = { 'alice': { user: { id: 'u1', name: 'Alice' }, ts: NOW - 1000 } }
    expect(resolveUserFromCache(cache, 'alice', NOW, TTL_MS)).toEqual({ id: 'u1', name: 'Alice' })
  })

  it('returns null when cache entry is expired', () => {
    const cache = { 'alice': { user: { id: 'u1' }, ts: NOW - TTL_MS - 1 } }
    expect(resolveUserFromCache(cache, 'alice', NOW, TTL_MS)).toBeNull()
  })

  it('returns null for missing key', () => {
    expect(resolveUserFromCache({}, 'nobody', NOW, TTL_MS)).toBeNull()
  })
})

describe('writeUserToCache', () => {
  it('returns new cache object without mutating input', () => {
    const original = {}
    const updated = writeUserToCache(original, 'alice', { id: 'u1' }, NOW)
    expect(updated['alice'].user).toEqual({ id: 'u1' })
    expect(original).toEqual({})  // immutable
  })
})

describe('isAccountId', () => {
  it('returns true for 24-char alphanumeric Atlassian ID', () => {
    expect(isAccountId('5f3d2c1b0a9e8d7c6b5a4f3e')).toBe(true)
  })

  it('returns false for email', () => {
    expect(isAccountId('alice@example.com')).toBe(false)
  })
})
