// Unit coverage for objectProfileMerge.mjs's pure transform. The five existing
// integration cases in runStageProfilesSnapshot.test.mjs drive this through a
// real run directory and assert the persisted result; these assert the merge
// rule itself, including the "never invent a profile" fallthrough.
import { describe, it, expect } from 'vitest'
import { mergeProfilesTransform } from '../../lib/object-provisioning/objectProfileMerge.mjs'

const snapshot = {
  profiles: {
    default: { role: 'admin', project: 'MicroStrategy Tutorial', target_path: '/Shared', password: 'runtime-only' },
    analyst: { role: 'analyst', project: 'MicroStrategy Tutorial', target_path: '/Analyst', password: 'runtime-only' },
  },
  default_profile: 'default',
}

describe('mergeProfilesTransform', () => {
  it('fills env_info from the object\'s named creation_profile', () => {
    const { strategy_objects: [obj] } = mergeProfilesTransform(snapshot, 'default')({
      strategy_objects: [{ name: 'a', creation_profile: 'analyst' }],
    })
    expect(obj.env_info).toEqual({ role: 'analyst', project: 'MicroStrategy Tutorial', target_path: '/Analyst' })
  })

  it('falls back to the run default when the object names no profile', () => {
    const { strategy_objects: [obj] } = mergeProfilesTransform(snapshot, 'analyst')({
      strategy_objects: [{ name: 'a' }],
    })
    expect(obj.env_info).toEqual({ role: 'analyst', project: 'MicroStrategy Tutorial', target_path: '/Analyst' })
  })

  it('falls back to the literal "default" profile when there is no run default either', () => {
    const { strategy_objects: [obj] } = mergeProfilesTransform(snapshot, null)({
      strategy_objects: [{ name: 'a' }],
    })
    expect(obj.env_info).toEqual({ role: 'admin', project: 'MicroStrategy Tutorial', target_path: '/Shared' })
  })

  it('layers creation_profile_overrides on top of the snapshot values', () => {
    const { strategy_objects: [obj] } = mergeProfilesTransform(snapshot, 'default')({
      strategy_objects: [{ name: 'a', creation_profile: 'analyst', creation_profile_overrides: { target_path: '/Custom' } }],
    })
    expect(obj.env_info).toEqual({ role: 'analyst', project: 'MicroStrategy Tutorial', target_path: '/Custom' })
  })

  it('does not merge a profile into an object already reused from inventory', () => {
    const entry = { name: 'a', created: true, reused_from_inventory: true, env_info: {} }
    const { strategy_objects: [obj] } = mergeProfilesTransform(snapshot, 'default')({ strategy_objects: [entry] })
    expect(obj).toBe(entry)
    expect(obj.env_info).toEqual({})
  })

  it('NEVER invents a profile — an unmatched name leaves the entry byte-identical', () => {
    const entry = { name: 'a', creation_profile: 'nonesuch' }
    const { strategy_objects: [obj] } = mergeProfilesTransform(snapshot, 'default')({ strategy_objects: [entry] })
    expect(obj).toBe(entry)
    expect(obj.env_info).toBeUndefined()
  })

  it('preserves every other top-level key, and tolerates an absent strategy_objects', () => {
    const result = mergeProfilesTransform(snapshot, 'default')({ standalone_files: [{ name: 'f' }], schema_version: 'v1' })
    expect(result.standalone_files).toEqual([{ name: 'f' }])
    expect(result.schema_version).toBe('v1')
    expect(result.strategy_objects).toEqual([])
  })

  it('does not mutate its input', () => {
    const input = { strategy_objects: [{ name: 'a', creation_profile: 'analyst' }] }
    mergeProfilesTransform(snapshot, 'default')(input)
    expect(input.strategy_objects[0].env_info).toBeUndefined()
  })
})
