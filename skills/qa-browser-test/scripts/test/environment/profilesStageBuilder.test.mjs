import { describe, it, expect } from 'vitest'
import { extractProfilesNeeded, computeMissingFields, buildProfilesManifest } from '../../lib/environment/profilesStageBuilder.mjs'

describe('profilesStageBuilder — extractProfilesNeeded', () => {
  it('returns unique profile names from strategy_objects', () => {
    const objects = {
      strategy_objects: [
        { name: 'A', creation_profile: 'admin-shared', scenarios: ['s1'] },
        { name: 'B', creation_profile: 'admin-shared', scenarios: ['s2'] },
        { name: 'C', creation_profile: 'user-folder', scenarios: ['s3'] },
      ],
    }
    const result = extractProfilesNeeded(objects, null)
    expect(result.names).toEqual(['admin-shared', 'user-folder'])
  })

  it('falls back to the provided runDefault when object lacks creation_profile', () => {
    const objects = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }] }
    const result = extractProfilesNeeded(objects, 'admin-shared')
    expect(result.names).toEqual(['admin-shared'])
  })

  it('synthesizes "default" when no runDefault and object lacks creation_profile', () => {
    const objects = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }] }
    const result = extractProfilesNeeded(objects, null)
    expect(result.names).toEqual(['default'])
    expect(result.synthetic).toBe(true)
  })

  it('returns empty when there are no strategy_objects', () => {
    const objects = { strategy_objects: [] }
    const result = extractProfilesNeeded(objects, null)
    expect(result.names).toEqual([])
  })

  it('builds used_by map linking profiles to (object, scenarios) tuples', () => {
    const objects = {
      strategy_objects: [
        { name: 'A', creation_profile: 'p1', scenarios: ['s1', 's2'] },
        { name: 'B', creation_profile: 'p1', scenarios: ['s3'] },
      ],
    }
    const result = extractProfilesNeeded(objects, null)
    expect(result.used_by.p1).toEqual([
      { object: 'A', scenarios: ['s1', 's2'] },
      { object: 'B', scenarios: ['s3'] },
    ])
  })
})

const FULL_PROFILE = {
  role: 'library', url: 'https://x', username: 'u',
  password: 'p', project: 'P', target_path: '/x/',
}

describe('profilesStageBuilder — computeMissingFields', () => {
  it('returns empty missing + no conflicts when registry has all fields', () => {
    const result = computeMissingFields('p1', { ...FULL_PROFILE }, {}, {})
    expect(result.known).toMatchObject({
      role: 'library', url: 'https://x', username: 'u',
      project: 'P', target_path: '/x/',
    })
    expect(result.known).not.toHaveProperty('password')
    expect(result.missing).toEqual([])
    expect(result.conflicts).toEqual([])
  })

  it('lists REQUIRED fields absent from registry + runtime + flag overrides', () => {
    const result = computeMissingFields('p1', {}, {}, {})
    expect(result.missing).toEqual([
      'role', 'project', 'target_path', 'url', 'username', 'password',
    ])
  })

  it('lets runtime values fill missing fields', () => {
    const result = computeMissingFields('p1', {}, { role: 'library', url: 'https://x' }, {})
    expect(result.known.role).toBe('library')
    expect(result.known.url).toBe('https://x')
    expect(result.missing).not.toContain('role')
    expect(result.missing).not.toContain('url')
  })

  it('lets flag overrides fill missing fields with highest precedence', () => {
    const result = computeMissingFields(
      'p1',
      { ...FULL_PROFILE },
      { url: 'https://runtime' },
      { url: 'https://flag' },
    )
    expect(result.known.url).toBe('https://flag')
  })

  it('reports conflicts when registry and runtime values differ', () => {
    const result = computeMissingFields(
      'p1',
      { ...FULL_PROFILE, url: 'https://old' },
      { url: 'https://new' },
      {},
    )
    expect(result.conflicts).toEqual([
      { field: 'url', registry_value: 'https://old', runtime_value: 'https://new' },
    ])
  })
})

describe('profilesStageBuilder — buildProfilesManifest', () => {
  const OBJECTS = {
    strategy_objects: [
      { name: 'A', creation_profile: 'p1', scenarios: ['s1'] },
      { name: 'B', creation_profile: 'p2', scenarios: ['s2'] },
    ],
  }
  const REG = {
    version: 1,
    default_profile: 'p1',
    profiles: {
      p1: { role: 'library', url: 'https://x', username: 'u', password: 'p', project: 'P', target_path: '/x/' },
    },
  }

  it('emits the documented top-level shape', () => {
    const m = buildProfilesManifest({
      runId: 'BCED-4945',
      runDir: '/run/dir',
      registryPath: '/reg.json',
      objectsToCreate: OBJECTS,
      registry: REG,
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    expect(m.type).toBe('profile_collection')
    expect(m.run_id).toBe('BCED-4945')
    expect(m.snapshot_path).toBe('/run/dir/profiles_snapshot.json')
    expect(m.registry_path).toBe('/reg.json')
    expect(m.supporting_objects_prompt).toBe(true)
  })

  it('emits one profile entry per needed profile, each with used_by', () => {
    const m = buildProfilesManifest({
      runId: 'X',
      runDir: '/r',
      registryPath: '/reg.json',
      objectsToCreate: OBJECTS,
      registry: REG,
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    expect(m.profiles.length).toBe(2)
    const byName = Object.fromEntries(m.profiles.map((p) => [p.name, p]))
    expect(byName.p1.used_by).toEqual([{ object: 'A', scenarios: ['s1'] }])
    expect(byName.p2.used_by).toEqual([{ object: 'B', scenarios: ['s2'] }])
  })

  it('fills missing + known per profile', () => {
    const m = buildProfilesManifest({
      runId: 'X',
      runDir: '/r',
      registryPath: '/reg.json',
      objectsToCreate: OBJECTS,
      registry: REG,
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    const p1 = m.profiles.find((p) => p.name === 'p1')
    expect(p1.missing).toEqual([])
    const p2 = m.profiles.find((p) => p.name === 'p2')
    expect(p2.missing.length).toBeGreaterThan(0)
  })

  it('flags synthetic default when no default and objects lack profiles', () => {
    const objs = { strategy_objects: [{ name: 'A', scenarios: ['s1'] }] }
    const m = buildProfilesManifest({
      runId: 'X',
      runDir: '/r',
      registryPath: '/reg.json',
      objectsToCreate: objs,
      registry: { version: 1, default_profile: null, profiles: {} },
      runtimeProfiles: {},
      flagOverrides: {},
      cliDefault: null,
    })
    expect(m.synthetic_default).toBe(true)
    expect(m.profiles[0].name).toBe('default')
  })
})
