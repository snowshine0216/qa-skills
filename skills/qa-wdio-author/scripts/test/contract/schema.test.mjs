import { describe, it, expect } from 'vitest'
import {
  CONTRACT_SCHEMA_VERSION,
  CONTRACT_SCHEMA_VERSION_V1,
  CONTRACT_SCHEMA_VERSION_V2,
  CONTRACT_SCHEMA_VERSION_V3,
  CONTRACT_TOP_LEVEL_KEYS,
  CONTRACT_TOP_LEVEL_KEYS_V1,
  CONTRACT_TOP_LEVEL_KEYS_V2,
  CONTRACT_TOP_LEVEL_KEYS_V3,
  CONTRACT_MODES,
  BINDING_REQUIREMENT_KINDS,
  CONTRACT_PATH_ROOT,
  V2_CASE_KEYS,
  V2_PROCEDURE_KEYS,
  V2_STEP_KEYS,
  COVERAGE_DISPOSITIONS,
  CASE_MODES,
  UI_CASE_MODES,
  WDIO_REQUIREMENT_KEYS,
  WDIO_REQUIREMENT_SOURCE_KINDS,
  WDIO_TARGET_KEYS,
  COVERAGE_MAP_KEYS,
} from '../../lib/contract/schema.mjs'

describe('CONTRACT_SCHEMA_VERSION', () => {
  it('defaults new runs to v3 and keeps the v1 and v2 constants', () => {
    expect(CONTRACT_SCHEMA_VERSION_V1).toBe('wdio-author-contract/v1')
    expect(CONTRACT_SCHEMA_VERSION_V2).toBe('wdio-author-contract/v2')
    expect(CONTRACT_SCHEMA_VERSION_V3).toBe('wdio-author-contract/v3')
    expect(CONTRACT_SCHEMA_VERSION).toBe(CONTRACT_SCHEMA_VERSION_V3)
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

  it('pins the WDIO path root and exact v1 top-level keys', () => {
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
    expect(CONTRACT_TOP_LEVEL_KEYS_V1).toBe(CONTRACT_TOP_LEVEL_KEYS)
    expect(Object.isFrozen(CONTRACT_TOP_LEVEL_KEYS)).toBe(true)
  })

  it('places requirements and coverage_map immediately after selected_cases in v2 keys', () => {
    expect([...CONTRACT_TOP_LEVEL_KEYS_V2]).toEqual([
      'version',
      'repository',
      'base',
      'head',
      'mode',
      'suite_slug',
      'config_path',
      'selected_cases',
      'requirements',
      'coverage_map',
      'spec_paths',
      'declared_changes',
      'user_roles',
      'binding_requirements',
      'local_command',
      'pr',
      'ci',
    ])
    expect(Object.isFrozen(CONTRACT_TOP_LEVEL_KEYS_V2)).toBe(true)
  })

  it('adds required clarification_sha256 to v3 top-level keys', () => {
    expect([...CONTRACT_TOP_LEVEL_KEYS_V3]).toEqual([
      ...CONTRACT_TOP_LEVEL_KEYS_V2,
      'clarification_sha256',
    ])
    expect(Object.isFrozen(CONTRACT_TOP_LEVEL_KEYS_V3)).toBe(true)
  })

  it('freezes v2 case, procedure, step, mode, and coverage constants', () => {
    expect([...V2_CASE_KEYS]).toEqual([
      'id',
      'spec_path',
      'purpose',
      'objects',
      'modes',
      'source_requirement_ids',
      'procedure',
    ])
    expect([...V2_PROCEDURE_KEYS]).toEqual([
      'preconditions',
      'steps',
      'cleanup',
      'oracle_refs',
    ])
    expect([...V2_STEP_KEYS]).toEqual(['action', 'expected'])
    expect([...COVERAGE_DISPOSITIONS]).toEqual([
      'selected_case',
      'lower_level',
      'deferred',
      'out_of_scope',
    ])
    expect([...CASE_MODES]).toEqual(['authoring', 'consumption', 'api'])
    expect([...UI_CASE_MODES]).toEqual(['authoring', 'consumption'])
    expect(Object.isFrozen(V2_CASE_KEYS)).toBe(true)
    expect(Object.isFrozen(V2_PROCEDURE_KEYS)).toBe(true)
    expect(Object.isFrozen(V2_STEP_KEYS)).toBe(true)
    expect(Object.isFrozen(COVERAGE_DISPOSITIONS)).toBe(true)
    expect(Object.isFrozen(CASE_MODES)).toBe(true)
    expect(Object.isFrozen(UI_CASE_MODES)).toBe(true)
  })

  it('freezes WDIO requirement and coverage_map exact keys', () => {
    expect([...WDIO_REQUIREMENT_KEYS]).toEqual([
      'id',
      'source_kind',
      'title',
      'priority',
      'targets',
      'steps',
    ])
    expect([...WDIO_REQUIREMENT_SOURCE_KINDS]).toEqual([
      'plan',
      'qpo_sidecar',
      'e2e_table',
      'operator_request',
    ])
    expect([...WDIO_TARGET_KEYS]).toEqual(['surface', 'mode'])
    expect([...COVERAGE_MAP_KEYS]).toEqual([
      'requirement_id',
      'disposition',
      'case_ids',
      'evidence_refs',
      'rationale',
    ])
    expect(Object.isFrozen(WDIO_REQUIREMENT_KEYS)).toBe(true)
    expect(Object.isFrozen(WDIO_REQUIREMENT_SOURCE_KINDS)).toBe(true)
    expect(Object.isFrozen(WDIO_TARGET_KEYS)).toBe(true)
    expect(Object.isFrozen(COVERAGE_MAP_KEYS)).toBe(true)
  })
})
