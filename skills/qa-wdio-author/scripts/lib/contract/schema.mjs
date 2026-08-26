export const CONTRACT_SCHEMA_VERSION = 'wdio-author-contract/v1'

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

export const CONTRACT_MODES = Object.freeze(['refactor', 'create'])

export const BINDING_REQUIREMENT_KINDS = Object.freeze([
  'object_id_name',
  'string_array',
])

export const CONTRACT_PATH_ROOT = 'tests/wdio/'
