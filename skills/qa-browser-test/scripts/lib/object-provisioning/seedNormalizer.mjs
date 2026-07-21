// Pure: rich qa-plan-orchestrator objects_to_create.json → flat canonical schema.
//
// Input: { dashboards?, personal_views?, documents?, users?, strategy_objects?,
//          standalone_files?, creation_invariants?, best_effort_setup_notes?,
//          backward_compatibility_notes? }
//   OR sub-object-v1 matrix: { schema_version: 'sub-object-v1', chapters[], objects[], … }
// Output (legacy): { standalone_files, strategy_objects, typed_index, seed_metadata, warnings }
// Output (matrix): { schema_version, chapters, objects, environment, conventions,
//                    open_questions, deferred, source_matrix, feature, title, description,
//                    strategy_objects:[], standalone_files:[], typed_index, seed_metadata, warnings:[] }
//
// All entries get `source: "seed"`. Rich typed categories are flattened into
// strategy_objects[] with the correct object_type. Category-specific extras are
// preserved under typed_payload so downstream stages that want them can read.

import { isSubObjectV1 } from '../test-plan/subObjectV1.mjs'

const TYPED_CATEGORIES = [
  ['dashboards', 'dashboard', ['documentID', 'shape', 'purpose']],
  ['personal_views', 'personal_view', [
    'owner', 'source_dashboard', 'captured_manipulations',
    'captured_state_note', 'verified', 'automation_note',
  ]],
  ['documents', 'document', ['documentID', 'shape']],
  ['users', 'user', ['profile']],
]

const METADATA_KEYS = [
  'creation_invariants',
  'best_effort_setup_notes',
  'backward_compatibility_notes',
]

function deriveCreationSteps(entry) {
  const steps = entry?.creation_spec?.steps
  return Array.isArray(steps) ? steps.join('\n') : ''
}

function pickFields(src, keys) {
  const out = {}
  for (const k of keys) {
    if (src[k] !== undefined) out[k] = src[k]
  }
  return out
}

function buildTypedEntry(entry, objectType, payloadKeys, source) {
  if (!entry?.name) {
    throw new Error(`normalizeSeed: name is required for ${objectType} entry`)
  }
  const flat = {
    name: entry.name,
    object_type: objectType,
    created: entry.created ?? false,
    creation_steps: deriveCreationSteps(entry),
    env_info: {},
    source,
  }
  const typed_payload = pickFields(entry, payloadKeys)
  if (Object.keys(typed_payload).length > 0) flat.typed_payload = typed_payload
  if (entry.purpose) flat.when_to_use = entry.purpose
  return flat
}

function passThroughStrategyObject(entry, source) {
  if (!entry?.name) {
    throw new Error(`normalizeSeed: strategy_objects entry is missing required 'name' field`)
  }
  // Strip runtime-only fields that may contain credentials (env_info) or stale state
  // so a previously-run objects_to_create.json cannot leak secrets into the audit prompt.
  const { env_info, status, created_at, updated_at, ...rest } = entry
  return { ...rest, env_info: {}, source }
}

function passThroughStandaloneFile(entry, source) {
  if (!entry?.name) {
    throw new Error(`normalizeSeed: standalone_files entry is missing required 'name' field`)
  }
  // Strip runtime-only fields to prevent credential leakage (same rationale as strategy objects).
  const { env_info, status, created_at, updated_at, ...rest } = entry
  return { ...rest, source }
}

export function normalizeSeed(raw, issueKey) { // issueKey reserved for future use
  if (isSubObjectV1(raw)) {
    return {
      schema_version: 'sub-object-v1',
      feature: raw.feature,
      title: raw.title,
      description: raw.description,
      environment: raw.environment,
      source_matrix: raw.source_matrix,
      conventions: raw.conventions,
      deferred: raw.deferred,
      open_questions: raw.open_questions,
      chapters: raw.chapters,
      objects: raw.objects,
      // legacy arrays kept empty so id-keyed readers see no legacy entries
      strategy_objects: [],
      standalone_files: [],
      typed_index: { dashboard: [], personal_view: [], document: [], user: [] },
      seed_metadata: {
        schema: 'sub-object-v1',
        chapters_count: (raw.chapters || []).length,
        objects_count: (raw.objects || []).length,
      },
      warnings: [],
    }
  }
  // ----- existing legacy normalization below (unchanged) -----
  const warnings = []
  const seenAcrossCategories = new Map() // name → category
  let strategy_objects = []
  const typed_index = { dashboard: [], personal_view: [], document: [], user: [] }

  function recordCategory(name, category) {
    const existing = seenAcrossCategories.get(name)
    if (existing && existing !== category) {
      throw new Error(`normalizeSeed: name '${name}' appears as both ${existing} and ${category} — rename one`)
    }
    seenAcrossCategories.set(name, category)
  }

  function dedupeAndPush(list, entry, category) {
    const existingIdx = list.findIndex(e => e.name === entry.name && e.object_type === entry.object_type)
    if (existingIdx >= 0) {
      warnings.push(`normalizeSeed: duplicate name '${entry.name}' in ${category} — later entry wins`)
      return list.map((e, i) => (i === existingIdx ? entry : e))
    }
    if (typed_index[category]) typed_index[category] = [...typed_index[category], entry.name]
    return [...list, entry]
  }

  for (const [sourceKey, objectType, payloadKeys] of TYPED_CATEGORIES) {
    const arr = Array.isArray(raw?.[sourceKey]) ? raw[sourceKey] : []
    for (const entry of arr) {
      recordCategory(entry?.name, objectType)
      const flat = buildTypedEntry(entry, objectType, payloadKeys, 'seed')
      strategy_objects = dedupeAndPush(strategy_objects, flat, objectType)
    }
  }

  for (const entry of Array.isArray(raw?.strategy_objects) ? raw.strategy_objects : []) {
    recordCategory(entry?.name, entry?.object_type || 'strategy_object')
    strategy_objects = [...strategy_objects, passThroughStrategyObject(entry, 'seed')]
  }

  let standalone_files = []
  for (const entry of Array.isArray(raw?.standalone_files) ? raw.standalone_files : []) {
    standalone_files = [...standalone_files, passThroughStandaloneFile(entry, 'seed')]
  }

  const seed_metadata = {}
  for (const k of METADATA_KEYS) {
    if (raw?.[k] !== undefined) seed_metadata[k] = raw[k]
  }

  return { standalone_files, strategy_objects, typed_index, seed_metadata, warnings }
}
