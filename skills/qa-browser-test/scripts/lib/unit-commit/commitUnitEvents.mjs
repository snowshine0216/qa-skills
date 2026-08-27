// Phase 4 of a unit commit (atomicUnitCommit.mjs's commitUnitLocked): the terminal event
// this unit appends to events.jsonl, plus the object-only inventory-sync hook that rides
// along with it. Relocated from commitUnitLocked, its only caller.
//
// Both appends pass `{ locked: true }` — commitUnitLocked already holds commitUnit's
// withCommitLock, and the lock is not reentrant.
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { appendObjectEndEvent, appendScenarioEndEvent } from './eventsLogger.mjs'
import { maybeRecordToInventory } from '../object-provisioning/inventorySyncHook.mjs'
import { traceSilentFailure, describeCause } from '../trace/silentFailure.mjs'

const SKIPPED_SILENTLY = ['disabled', 'not-created']

/**
 * Best-effort: a created object is offered to the shared object inventory so
 * later runs can reuse it. Never fails the commit — the object itself is already
 * committed, and neither a declined sync nor a thrown one changes that.
 *
 * B3: the console.warn stays EXACTLY as it was — it is what an operator watching
 * the run sees — and the throw is additionally recorded. A warning printed once
 * into a scrolling log is not a record: this hook failing every time is why a
 * later run re-created objects it already had, and nothing in that run's report
 * could have said so.
 *
 * `sync` is injectable so the throw path can be exercised without a repo
 * inventory to break on.
 */
export async function recordToInventoryTraced({ runDir, unitId, result, sync = null }) {
  const call = sync ?? ((input) => maybeRecordToInventory({ ...input, repoRoot: resolveRepoRoot() }))
  try {
    const outcome = await call({ runDir, unitId, result })
    if (!outcome.recorded && outcome.reason && !SKIPPED_SILENTLY.includes(outcome.reason)) {
      console.warn(`[inventory-sync] skipped for ${unitId}: ${outcome.reason}`)
    }
  } catch (e) {
    console.warn(`[inventory-sync] threw for ${unitId}:`, e.message)
    await traceSilentFailure(runDir, {
      step: 'inventory_sync',
      code: 'inventory_sync_failed',
      detail: `${unitId}: ${describeCause(e)}`,
    })
  }
}

/**
 * Appends this unit's terminal event. An object reports the status derived at validation
 * time (`objectStatus`, which for a component-aware result is derived from the components
 * rather than read off the document); a scenario reports `result.status` directly.
 */
export async function appendUnitEndEvent({ runDir, kind, unitId, attempt, objectStatus, result, completedAt, canonicalResultSha256 }) {
  const timestamp = completedAt
  if (kind !== 'object') {
    await appendScenarioEndEvent(
      runDir, {
        stage: 'execution', attempt, scenario_id: unitId, status: result.status, timestamp,
        canonicalResultSha256,
      }, { locked: true })
    return
  }
  await appendObjectEndEvent(
    runDir, {
      stage: 'object_creation', attempt, object_name: unitId, status: objectStatus, timestamp,
      canonicalResultSha256,
    }, { locked: true })
  await recordToInventoryTraced({ runDir, unitId, result })
}
