import { describe, it, expect } from 'vitest'
import {
  CONTRACT_SCHEMA_VERSION,
  CONTRACT_TOP_LEVEL_KEYS,
  CONTRACT_MODES,
  BINDING_REQUIREMENT_KINDS,
  CONTRACT_PATH_ROOT,
} from '../../lib/contract/schema.mjs'

describe('CONTRACT_SCHEMA_VERSION', () => {
  it('is pinned to wdio-author-contract/v1', () => {
    expect(CONTRACT_SCHEMA_VERSION).toBe('wdio-author-contract/v1')
  })
})

describe('generic-v2 contract schema data', () => {
  it('freezes allowed modes and binding-requirement kinds', () => {
    expect([...CONTRACT_MODES]).toEqual(['refactor', 'create'])
    expect([...BINDING_REQUIREMENT_KINDS]).toEqual(['object_id_name', 'string_array'])
    expect(Object.isFrozen(CONTRACT_MODES)).toBe(true)
    expect(Object.isFrozen(BINDING_REQUIREMENT_KINDS)).toBe(true)
  })

  it('does not treat folderPath as a binding kind', () => {
    expect(BINDING_REQUIREMENT_KINDS).not.toContain('folderPath')
  })

  it('pins the WDIO path root and exact top-level keys', () => {
    expect(CONTRACT_PATH_ROOT).toBe('tests/wdio/')
    expect([...CONTRACT_TOP_LEVEL_KEYS]).toEqual([
      'version',
      'repository',
      'base',
      'head',
      'mode',
      'suite_slug',
      'config_path',
      'selected_cases',
      'spec_paths',
      'declared_changes',
      'user_roles',
      'binding_requirements',
      'local_command',
      'pr',
      'ci',
    ])
    expect(Object.isFrozen(CONTRACT_TOP_LEVEL_KEYS)).toBe(true)
  })
})
