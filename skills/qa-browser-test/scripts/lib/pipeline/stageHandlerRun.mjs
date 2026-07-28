// skills/qa-browser-test/scripts/lib/pipeline/stageHandlerRun.mjs
// The stage-handler invocation and its two exits — a spawn handoff, or a logged
// failure — extracted from pipeline/stageDispatch.mjs's main during its
// decomposition (see docs/2026-07-27-qa-browser-test-runstage-decomposition/).

import { saveState } from '../run-context/workflowState.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { isSpawnSignal } from './spawnSignal.mjs'

/**
 * Pure. The debug-log payload for a stage that threw.
 *
 * The stack is clipped to its first three frames and flattened onto one line so
 * the entry stays a readable row in debugLog's markdown table: unclipped, a deep
 * async chain buries the message that matters under frames that do not. `?.`
 * guards the stackless throw — `throw 'string'`-style faults reach here too, and
 * losing the message to a TypeError while logging it would be the worst possible
 * trade. Note debugAppend itself is a no-op unless DEBUG_MODE=true, so on an
 * ordinary run this payload is built and discarded.
 */
export function debugErrorFields(stage, err) {
  return {
    stage,
    message: err.message,
    stack: err.stack?.split('\n').slice(0, 3).join(' | '),
  }
}

/**
 * Runs one stage handler and persists whatever state it returns.
 *
 * A SpawnSignal is not a failure: it means the handler wrote a manifest and wants
 * the orchestrator to dispatch a subagent, so the manifest path goes to stdout and
 * the process exits 0 WITHOUT saving state — the handler has already persisted
 * whatever it needed before throwing. Anything else is a real fault: it is appended
 * to the run's debug log first, so the record survives, and then rethrown.
 *
 * The RETURN VALUE reports which of those two exits fired. B1's trace has to
 * tell "paused for a subagent" apart from "ended", and the signal is caught and
 * swallowed here — a caller outside this function cannot see it, so it would
 * otherwise have to re-derive the distinction by re-reading stdout.
 */
export async function runStageHandler(handler, state, stageOpts, opts) {
  try {
    await saveState(await handler(state, stageOpts))
    return { outcome: 'closed', manifestPath: null }
  } catch (err) {
    if (isSpawnSignal(err)) {
      console.log(`SPAWN_MANIFEST: ${err.manifestPath}`)
      return { outcome: 'paused', manifestPath: err.manifestPath }
    }
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'error', debugErrorFields(opts.stage, err)))
    throw err
  }
}
