import { describe, it, expect } from 'vitest'
import { emptyRegistry, parseRegistry } from '../../lib/environment/profileRegistry.mjs'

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

import { upsertProfile } from '../../lib/environment/profileRegistry.mjs'

describe('profileRegistry — upsertProfile', () => {
  it('adds a new profile to an empty registry', () => {
    const before = emptyRegistry()
    const after = upsertProfile(before, 'admin-shared', { role: 'library', project: 'Tut' }, '2026-04-19T00:00:00Z')
    expect(after.profiles['admin-shared']).toEqual({
      role: 'library',
      project: 'Tut',
      updated_at: '2026-04-19T00:00:00Z',
    })
  })

  it('shallow-merges over an existing profile', () => {
    const before = {
      version: 1,
      default_profile: null,
      profiles: { foo: { role: 'library', project: 'Old', updated_at: 'prev' } },
    }
    const after = upsertProfile(before, 'foo', { project: 'New' }, '2026-04-19T00:00:00Z')
    expect(after.profiles.foo).toEqual({
      role: 'library',
      project: 'New',
      updated_at: '2026-04-19T00:00:00Z',
    })
  })

  it('does not mutate the input registry', () => {
    const before = emptyRegistry()
    const snapshot = JSON.parse(JSON.stringify(before))
    upsertProfile(before, 'foo', { role: 'library' }, '2026-04-19T00:00:00Z')
    expect(before).toEqual(snapshot)
  })
})

import { deleteProfile, resolveDefaultProfile } from '../../lib/environment/profileRegistry.mjs'

describe('profileRegistry — deleteProfile', () => {
  it('removes the named profile', () => {
    const before = {
      version: 1,
      default_profile: 'other',
      profiles: { foo: { role: 'library' }, other: { role: 'library' } },
    }
    const after = deleteProfile(before, 'foo')
    expect(after.profiles).toEqual({ other: { role: 'library' } })
  })

  it('clears default_profile when deleting the default', () => {
    const before = {
      version: 1,
      default_profile: 'foo',
      profiles: { foo: { role: 'library' } },
    }
    const after = deleteProfile(before, 'foo')
    expect(after.default_profile).toBeNull()
    expect(after.profiles).toEqual({})
  })

  it('is a no-op when the name is absent', () => {
    const before = emptyRegistry()
    const after = deleteProfile(before, 'missing')
    expect(after).toEqual(before)
  })
})

describe('profileRegistry — resolveDefaultProfile', () => {
  it('prefers the CLI-provided default', () => {
    const registry = { version: 1, default_profile: 'registry-default', profiles: { a: {}, b: {} } }
    expect(resolveDefaultProfile(registry, 'cli-default')).toBe('cli-default')
  })

  it('falls back to registry default_profile', () => {
    const registry = { version: 1, default_profile: 'registry-default', profiles: { a: {} } }
    expect(resolveDefaultProfile(registry, null)).toBe('registry-default')
  })

  it('returns null when nothing is set', () => {
    const registry = emptyRegistry()
    expect(resolveDefaultProfile(registry, null)).toBeNull()
  })
})

import { mergeProfileWithOverrides } from '../../lib/environment/profileRegistry.mjs'

describe('profileRegistry — mergeProfileWithOverrides', () => {
  const baseProfile = {
    role: 'library',
    project: 'Tutorial',
    target_path: '/Shared/',
    supporting_objects: [{ name: 'DS', type: 'dataset', location: '/Public/' }],
  }

  it('returns the profile unchanged when overrides are undefined', () => {
    expect(mergeProfileWithOverrides(baseProfile, undefined)).toEqual(baseProfile)
    expect(mergeProfileWithOverrides(baseProfile, null)).toEqual(baseProfile)
    expect(mergeProfileWithOverrides(baseProfile, {})).toEqual(baseProfile)
  })

  it('shallow-merges top-level fields', () => {
    const merged = mergeProfileWithOverrides(baseProfile, { target_path: '/Custom/' })
    expect(merged.target_path).toBe('/Custom/')
    expect(merged.project).toBe('Tutorial')
  })

  it('replaces supporting_objects array (does not append)', () => {
    const merged = mergeProfileWithOverrides(baseProfile, {
      supporting_objects: [{ name: 'X', type: 'attr', location: '/Other/' }],
    })
    expect(merged.supporting_objects).toEqual([
      { name: 'X', type: 'attr', location: '/Other/' },
    ])
  })

  it('does not mutate inputs', () => {
    const snap = JSON.parse(JSON.stringify(baseProfile))
    mergeProfileWithOverrides(baseProfile, { target_path: '/X/' })
    expect(baseProfile).toEqual(snap)
  })
})

import { missingRequiredFields, REQUIRED_PROFILE_FIELDS } from '../../lib/environment/profileRegistry.mjs'

describe('profileRegistry — missingRequiredFields', () => {
  it('exports the canonical required field list (no url/credentials — slot-aware)', () => {
    expect(REQUIRED_PROFILE_FIELDS).toEqual(['role', 'project', 'target_path'])
  })

  it('returns all fields for an empty profile', () => {
    expect(missingRequiredFields({})).toEqual([
      'role', 'project', 'target_path', 'url', 'username', 'password',
    ])
  })

  it('omits fields that are non-empty strings (direct credentials)', () => {
    const profile = {
      role: 'library', url: 'https://x', username: 'u',
      password: 'p', project: 'P', target_path: '/x/',
    }
    expect(missingRequiredFields(profile)).toEqual([])
  })

  it('treats empty string as missing', () => {
    const profile = {
      role: 'library', url: '', username: 'u',
      password: 'p', project: 'P', target_path: '/x/',
    }
    expect(missingRequiredFields(profile)).toEqual(['url'])
  })

  it('accepts url_slot in place of url', () => {
    const profile = {
      role: 'library', url_slot: 'default', username: 'u',
      password: 'p', project: 'P', target_path: '/x/',
    }
    expect(missingRequiredFields(profile)).toEqual([])
  })

  it('accepts user_slot in place of username+password', () => {
    const profile = {
      role: 'library', url: 'https://x', user_slot: 'admin',
      project: 'P', target_path: '/x/',
    }
    expect(missingRequiredFields(profile)).toEqual([])
  })

  it('accepts both url_slot and user_slot', () => {
    const profile = {
      role: 'library', url_slot: 'default', user_slot: 'admin',
      project: 'P', target_path: '/x/',
    }
    expect(missingRequiredFields(profile)).toEqual([])
  })
})

import { detectConflicts } from '../../lib/environment/profileRegistry.mjs'

describe('profileRegistry — detectConflicts', () => {
  it('returns empty array when runtime values are absent', () => {
    const registry = { url: 'https://a' }
    const runtime = {}
    expect(detectConflicts(registry, runtime)).toEqual([])
  })

  it('returns empty array when values match', () => {
    const registry = { url: 'https://a', username: 'u', password: 'p' }
    const runtime = { url: 'https://a', username: 'u', password: 'p' }
    expect(detectConflicts(registry, runtime)).toEqual([])
  })

  it('returns a conflict entry when url differs', () => {
    const registry = { url: 'https://a' }
    const runtime = { url: 'https://b' }
    expect(detectConflicts(registry, runtime)).toEqual([
      { field: 'url', registry_value: 'https://a', runtime_value: 'https://b' },
    ])
  })

  it('reports url + direct-credential conflicts when both sides have full credentials', () => {
    const registry = { url: 'https://a', username: 'u', password: 'p1' }
    const runtime = { url: 'https://b', username: 'v', password: 'p2' }
    expect(detectConflicts(registry, runtime)).toEqual([
      { field: 'url', registry_value: 'https://a', runtime_value: 'https://b' },
      { field: 'username', registry_value: 'u', runtime_value: 'v' },
      { field: 'password', registry_value: 'p1', runtime_value: 'p2' },
    ])
  })

  it('ignores fields missing from registry', () => {
    const registry = {}
    const runtime = { url: 'https://b' }
    expect(detectConflicts(registry, runtime)).toEqual([])
  })

  it('detects url_slot conflict', () => {
    const registry = { url_slot: 'default' }
    const runtime = { url_slot: 'staging' }
    expect(detectConflicts(registry, runtime)).toEqual([
      { field: 'url_slot', registry_value: 'default', runtime_value: 'staging' },
    ])
  })

  it('detects user_slot conflict', () => {
    const registry = { user_slot: 'admin' }
    const runtime = { user_slot: 'viewer' }
    expect(detectConflicts(registry, runtime)).toEqual([
      { field: 'user_slot', registry_value: 'admin', runtime_value: 'viewer' },
    ])
  })

  it('does not flag direct-credential conflict when only one side has full credentials', () => {
    const registry = { username: 'u' }
    const runtime = { username: 'v' }
    expect(detectConflicts(registry, runtime)).toEqual([])
  })
})
