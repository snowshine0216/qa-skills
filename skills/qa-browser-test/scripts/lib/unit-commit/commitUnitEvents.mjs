// Phase 4 of a unit commit (atomicUnitCommit.mjs's commitUnitLocked): the terminal event
// this unit appends to events.jsonl, plus the object-only inventory-sync hook that rides
// along with it. Relocated from commitUnitLocked, its only caller.
//
// Both appends pass `{ locked: true }` — commitUnitLocked already holds commitUnit's
// withCommitLock, and the lock is not reentrant.
import { nowIso } from '../../../../../lib/json-io.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { appendObjectEndEvent, appendScenarioEndEvent } from './eventsLogger.mjs'
import { maybeRecordToInventory } from '../object-provisioning/inventorySyncHook.mjs'

const SKIPPED_SILENTLY = ['disabled', 'not-created']

// Best-effort: a created object is offered to the shared object inventory so later runs can
// reuse it. Never fails the commit — the object itself is already committed, and neither a
// declined sync nor a thrown one changes that.
async function recordToInventory({ runDir, unitId, result }) {
  try {
    const sync = await maybeRecordToInventory({ runDir, unitId, result, repoRoot: resolveRepoRoot() })
    if (!sync.recorded && sync.reason && !SKIPPED_SILENTLY.includes(sync.reason)) {
      console.warn(`[inventory-sync] skipped for ${unitId}: ${sync.reason}`)
    }
  } catch (e) {
    console.warn(`[inventory-sync] threw for ${unitId}:`, e.message)
  }
}

/**
 * Appends this unit's terminal event. An object reports the status derived at validation
 * time (`objectStatus`, which for a component-aware result is derived from the components
 * rather than read off the document); a scenario reports `result.status` directly.
 */
export async function appendUnitEndEvent({ runDir, kind, unitId, attempt, objectStatus, result }) {
  const timestamp = nowIso()
  if (kind !== 'object') {
    await appendScenarioEndEvent(
      runDir, { stage: 'execution', attempt, scenario_id: unitId, status: result.status, timestamp }, { locked: true })
    return
  }
  await appendObjectEndEvent(
    runDir, { stage: 'object_creation', attempt, object_name: unitId, status: objectStatus, timestamp }, { locked: true })
  await recordToInventory({ runDir, unitId, result })
}
