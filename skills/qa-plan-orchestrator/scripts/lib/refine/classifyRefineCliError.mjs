// Pure: classifies an error caught at the --refine CLI main guard into either
// a spawn-handoff relay (SPAWN_MANIFEST on stdout, exit 0) or a generic
// error bucket (message on stderr, exit `.code` if finite else 1). Moved out
// of refine.mjs's main guard (batch-7, step 9: CLI translation).
//
// Deliberately does NOT import runRefine (or anything else from refine.mjs)
// — this leaf is a pure classifier the main guard CALLS, not a place that
// dispatches the verb. Importing runRefine here would create a new
// refine.mjs <-> refine/classifyRefineCliError.mjs cycle; keeping this
// direction-only (leaf has zero knowledge of its caller) is what avoids it.
import { OrchestratorSpawnSignal } from '../spawnAgents.mjs'

export function classifyRefineCliError(error) {
  if (error instanceof OrchestratorSpawnSignal) {
    return { kind: 'spawn', manifestPath: error.manifestPath }
  }
  return { kind: 'error', message: error.message, exitCode: Number.isFinite(error.code) ? error.code : 1 }
}
