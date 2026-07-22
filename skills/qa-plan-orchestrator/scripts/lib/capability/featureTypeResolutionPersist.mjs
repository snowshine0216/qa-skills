// Batch-8 extraction from runPhase.mjs (runPhase7 finalization service): the
// parity-map accretion gate + write, spec §2 back-test corpus (ADR 0025).
// Moved verbatim, no behavior change.
import { persistFeatureDecision } from './parityMapStore.mjs'

// Pure: gate for parity-map accretion (spec §2 back-test corpus). Under ADR 0025
// phase 2.5 already persisted every decided answer BEFORE dispatch, so this
// phase-7 write is a compatibility backstop, not the primary path. It requires a
// complete two-field answer — there is no guess left to accidentally promote
// (type_unconfirmed no longer exists; a run either decided or halted).
export function isFeatureTypeResolutionPersistable(task) {
  return Boolean(task && task.feature_type && task.capability_applicability && !task.type_unconfirmed)
}

// I/O: accrete this run's decision into its parity-map SHARD, through the single
// fail-closed store boundary (ADR 0025 §6). Delegating to persistFeatureDecision
// is what fixes the two properties this function used to get wrong: it no longer
// clobbers a corrupt map to a fresh base (which could erase every persisted
// answer and silently break "ask once"), and it no longer owns its own
// read-modify-write. Idempotent: re-persisting the same answer is a no-op write,
// and the additive merge preserves the capability association.
export async function persistFeatureTypeResolution(mapDir, featureId, resolution) {
  await persistFeatureDecision(mapDir, featureId, resolution)
}
