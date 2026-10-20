import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

// Shared by header summary and local objects slice: names/types/flags/locations,
// never scenarios[], creation_steps, or when_to_use.
export function leanObjectEntry(entry) {
  return {
    name: entry.name,
    object_type: entry.object_type,
    created: entry.created,
    reused_from_inventory: entry.reused_from_inventory,
    target_location: entry.target_location,
  }
}

// Pure: header objects ground truth needs fixture names/types/created-or-reused
// flags/target_location + counts — never scenarios[], creation_steps, when_to_use,
// or full binding rows. Embedding the whole objects JSON blows the 64 KiB
// reviewer-prompt ceiling (BCIN-9123: ~50 KiB of strategy_objects). Summarize instead.
export function headerObjectsSummary(objects, checkpointPresentation, bindReviewedFixtures = true) {
  const o = objects ?? {}
  const strategy_objects = (o.strategy_objects || []).map(leanObjectEntry)
  const standalone_files = (o.standalone_files || []).map(leanObjectEntry)
  return {
    ...fixtureBinding(objects, checkpointPresentation, bindReviewedFixtures),
    strategy_objects,
    standalone_files,
    strategy_objects_count: strategy_objects.length,
    standalone_files_count: standalone_files.length,
    iteration_fixture_bindings_count: (o.iteration_fixture_bindings || []).length,
    acceptance_fixture_bindings_count: (o.acceptance_fixture_bindings || []).length,
  }
}

export function fixtureBinding(objects, presentation, enabled) {
  return presentation && enabled ? { reviewed_fixture_inputs_sha256: sha256Bytes(canonicalLeanJson(objects ?? null)) } : {}
}
export function buildHeaderReviewObjectsBytes(objects, presentation, enabled = true) {
  return canonicalLeanJson(headerObjectsSummary(objects, presentation, enabled))
}
