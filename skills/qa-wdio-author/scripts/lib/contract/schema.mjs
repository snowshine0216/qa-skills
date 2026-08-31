export const CONTRACT_SCHEMA_VERSION_V1 = 'wdio-author-contract/v1'
export const CONTRACT_SCHEMA_VERSION_V2 = 'wdio-author-contract/v2'
export const CONTRACT_SCHEMA_VERSION = CONTRACT_SCHEMA_VERSION_V2

export const CONTRACT_TOP_LEVEL_KEYS = Object.freeze([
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

export const CONTRACT_TOP_LEVEL_KEYS_V1 = CONTRACT_TOP_LEVEL_KEYS

export const CONTRACT_TOP_LEVEL_KEYS_V2 = Object.freeze([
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

export const V2_CASE_KEYS = Object.freeze([
  'id',
  'spec_path',
  'purpose',
  'objects',
  'modes',
  'source_requirement_ids',
  'procedure',
])

export const V2_PROCEDURE_KEYS = Object.freeze([
  'preconditions',
  'steps',
  'cleanup',
  'oracle_refs',
])

export const V2_STEP_KEYS = Object.freeze(['action', 'expected'])

export const COVERAGE_DISPOSITIONS = Object.freeze([
  'selected_case',
  'lower_level',
  'deferred',
  'out_of_scope',
])

export const WDIO_REQUIREMENT_KEYS = Object.freeze([
  'id',
  'source_kind',
  'title',
  'priority',
  'targets',
  'steps',
])

export const WDIO_REQUIREMENT_SOURCE_KINDS = Object.freeze([
  'qpo_sidecar',
  'e2e_table',
  'operator_request',
])

export const WDIO_TARGET_KEYS = Object.freeze(['surface', 'mode'])

export const COVERAGE_MAP_KEYS = Object.freeze([
  'requirement_id',
  'disposition',
  'case_ids',
  'evidence_refs',
  'rationale',
])

export const CASE_MODES = Object.freeze(['authoring', 'consumption'])

export const CONTRACT_MODES = Object.freeze(['refactor', 'create'])

export const BINDING_REQUIREMENT_KINDS = Object.freeze([
  'object_id_name',
  'string_array',
])

export const CONTRACT_PATH_ROOT = 'tests/wdio/'
