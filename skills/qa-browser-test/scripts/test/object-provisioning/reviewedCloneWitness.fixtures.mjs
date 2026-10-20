import { assessCommitResult, checkComponentAwareResult } from '../../lib/unit-commit/commitResultValidation.mjs'
import { buildObjectEntryFields } from '../../lib/unit-commit/commitObjectManifestSync.mjs'
import { updateEntryStatus } from '../../lib/object-provisioning/objectsManifest.mjs'
import { findNamedEntry, mergeCloneCommitFields, overlayNamedEntry } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { readyComponent, AT } from './reviewedCloneOutcome.fixtures.mjs'

export const observation = (id, status = 'ready', metadata = {}) => {
  const ready = readyComponent(id)
  return { ...ready, ...metadata, status, verification: { ...ready.verification, status,
    detail: { retained: true }, ...(metadata.verification ?? {}) } }
}

// Forward oracle: actual production gates followed by actual production projections.
// The inverse compatibility/witness under test is never used to construct a live view.
export function productionOutcome(baseline, result, attempt = 1) {
  const assessed = assessCommitResult(result, 'object')
  const checked = checkComponentAwareResult(result)
  if (!assessed.isValid || !checked.ok) throw new Error(checked.code ?? 'RESULT_INVALID')
  const fields = buildObjectEntryFields({ unitId: 'Scratch', result, objectStatus: checked.status,
    canonicalErrors: result.errors ?? [], attempt, hasComponents: assessed.hasComponents, lastAttemptAt: AT })
  const updated = updateEntryStatus(baseline, 'Scratch', fields)
  const entry = findNamedEntry(updated, 'Scratch')
  return overlayNamedEntry(updated, 'Scratch', mergeCloneCommitFields({ entry, result, fields: {} }))
}

export const resultOf = (components) => components === undefined ? { status: 'failed' } : { components }
export function orderedSubsets(ids) {
  return [[], ...ids.flatMap((id, index) => orderedSubsets(ids.filter((_, i) => i !== index))
    .map((rest) => [id, ...rest]))]
}
export const STATIC_NEGATIVES = [
  { creation_steps: 'Changed instructions' }, { creation_definition: { changed: true } },
  { typed_payload: { changed: true } }, { creation_invariants: ['Changed intent'] },
  { iteration_fixture_bindings: [{ changed: true }] }, { source: 'inventory' },
  { reused_from_inventory: true }, { target_location: '\\Changed' },
  { clone_route: 'independent' }, { source_object_id: 'c'.repeat(32) }, { unknown_declaration: true },
]
