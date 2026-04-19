import { describe, it, expect } from 'vitest'
import { emptyRegistry, parseRegistry } from '../lib/profileRegistry.mjs'

describe('profileRegistry — parseRegistry', () => {
  it('returns an emptyRegistry shape for null/undefined input', () => {
    expect(parseRegistry(null)).toEqual(emptyRegistry())
    expect(parseRegistry(undefined)).toEqual(emptyRegistry())
  })

  it('returns an emptyRegistry shape for an empty object', () => {
    expect(parseRegistry({})).toEqual(emptyRegistry())
  })

  it('preserves a valid registry unchanged (aside from defaults)', () => {
    const input = {
      version: 1,
      default_profile: 'admin-shared',
      profiles: {
        'admin-shared': { role: 'library', project: 'Tutorial' },
      },
    }
    expect(parseRegistry(input)).toEqual({
      version: 1,
      default_profile: 'admin-shared',
      profiles: {
        'admin-shared': { role: 'library', project: 'Tutorial' },
      },
    })
  })

  it('fills in missing top-level fields with defaults', () => {
    const result = parseRegistry({ profiles: { foo: { role: 'library' } } })
    expect(result.version).toBe(1)
    expect(result.default_profile).toBeNull()
    expect(result.profiles).toEqual({ foo: { role: 'library' } })
  })
})

describe('profileRegistry — emptyRegistry', () => {
  it('returns { version: 1, default_profile: null, profiles: {} }', () => {
    expect(emptyRegistry()).toEqual({ version: 1, default_profile: null, profiles: {} })
  })
})
