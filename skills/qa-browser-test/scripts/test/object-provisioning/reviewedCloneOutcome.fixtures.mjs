import { resolveCloneRoutes, findNamedEntry, mergeCloneCommitFields, overlayNamedEntry } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { updateEntryStatus } from '../../lib/object-provisioning/objectsManifest.mjs'
import { buildObjectEntryFields } from '../../lib/unit-commit/commitObjectManifestSync.mjs'
import { checkComponentAwareResult } from '../../lib/unit-commit/commitResultValidation.mjs'

export const AT = '2026-10-20T06:30:00.000Z'
export const cloneFixture = () => resolveCloneRoutes({ aggregate: { strategy_objects: [
  { name: 'Base', object_type: 'report', source: 'inventory', object_id: 'a'.repeat(32), created: true, status: 'created', folder_path: '\\QA', creation_steps: 'Reviewed base recipe' },
  { name: 'Scratch', object_type: 'report', source: 'clone', clone_of: 'Base', clone_owner: { scenario_id: 'scenario-01' }, created: false, status: 'pending', folder_path: '\\QA', creation_steps: 'Reviewed clone recipe' },
], standalone_files: [] } }).aggregate

export const readyComponent = (id) => ({ component_id: id, status: 'ready', verification: {
  component_id: id, verified_field: id, observed_value: id === 'object_id' ? 'b'.repeat(32) : 'Scratch',
  verified_at: AT, status: 'ready', evidence_ref: 'safe/synthetic.png',
} })
export const cloneResult = (ids) => ({ status: 'created', components: ids.map(readyComponent), completed_at: AT })

// The production mirror's pure steps, without substituting any decisive gate.
export function projectedCloneOutcome(baseline, ids, attempt = 1) {
  const result = cloneResult(ids)
  const validation = checkComponentAwareResult(result)
  if (!validation.ok) throw new Error('Synthetic result failed the real component gate')
  const fields = buildObjectEntryFields({ unitId: 'Scratch', result, objectStatus: validation.status,
    canonicalErrors: [], attempt, hasComponents: true, lastAttemptAt: AT })
  const updated = updateEntryStatus(baseline, 'Scratch', fields)
  const entry = findNamedEntry(updated, 'Scratch')
  const patch = mergeCloneCommitFields({ entry, result, fields: {} })
  return { updated, patch, live: overlayNamedEntry(updated, 'Scratch', patch) }
}

export const patchClone = (aggregate, fields) => ({ ...aggregate, strategy_objects: aggregate.strategy_objects.map((e) =>
  e.name === 'Scratch' ? { ...e, ...fields } : e) })
