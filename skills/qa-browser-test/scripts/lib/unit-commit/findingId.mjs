// Pure: mint the committer-assigned unique finding identity.
// Format: <unit_id>:<gen>:<seq>. Distinct from QPO's AF-* namespace by construction.
import { assertGeneration } from './unitContainer.mjs'

export function mintFindingId({ unitId, generation, seq }) {
  if (typeof unitId !== 'string' || unitId.includes(':')) {
    throw new Error(`Invalid unit id "${unitId}" for finding_id: must be a string without ':'`)
  }
  // F7: validate generation is a positive integer (gen:0 or gen:-1 would silently yield
  // an invalid id; reuse the same contract enforced by unitContainer.assertGeneration).
  assertGeneration(generation)
  return `${unitId}:${generation}:${seq}`
}

// Pure: does this record need a finding_id stamped (back-fill)?
export function needsBackfill(record) {
  return !record || typeof record.finding_id !== 'string' || record.finding_id.length === 0
}
