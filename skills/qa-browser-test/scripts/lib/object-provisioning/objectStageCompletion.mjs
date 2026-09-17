// skills/qa-browser-test/scripts/lib/object-provisioning/objectStageCompletion.mjs
// How Stage 5 (object_creation) finishes without dispatching, extracted from
// objectCreationStage.mjs's runObjectCreation. Three call sites shared this
// shape verbatim — the absent-manifest skip, the matrix all-pages-done
// completion, and the legacy nothing-pending completion — each re-spelling the
// same "warn if any real work landed, then completed-or-skipped" sequence.
//
// Stage-5 handoff completeness guard. Emits a non-silent console.warn listing any objects
// left in a NON-terminal status (not created/partial/failed) — catches pending, in_progress,
// and off-enum values like 'planned' that the created-flag filter may have missed before the
// final report. WARNING only: partial/failed objects are legitimate terminal states and are
// NOT flagged. Works for both legacy and sub-object-v1 (matrix) manifests.
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { incompleteObjectsAtHandoff, partialObjectsComponentGaps } from './objectsManifest.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { objectCreationMode } from '../trace/stageExecutionMode.mjs'

export const objectCompletionMode = (options = {}) => objectCreationMode(options)

/**
 * Pure: the handoff warning texts for a Stage-5 manifest, in emission order.
 * Empty for a clean handoff — the caller warns once per returned message, so
 * "how many warnings" and "what they say" are both assertable without spying
 * on the console.
 */
export function handoffWarningMessages(objectsManifest) {
  const messages = []

  const incomplete = incompleteObjectsAtHandoff(objectsManifest)
  if (incomplete.length > 0) {
    const summary = incomplete
      .map((o) => `"${o.name ?? o.id}" (status: ${o.status ?? 'unknown'})`)
      .join(', ')
    messages.push(
      `[object_creation:handoff] ${incomplete.length} object(s) left in non-terminal status at Stage-5 handoff: ${summary}. ` +
      `These were not reached by the executor — verify they were built or mark them failed.`
    )
  }

  // Checklist 2 / Task 6 (fix A4): 'partial' is terminal (never flagged above), but that
  // hides WHICH component(s) kept the object out of 'created' — surface those explicitly
  // (partialObjectsComponentGaps, left unwired by C2.4) so a handoff reader never has to
  // open every partial object's components[] by hand to find the retryable gap.
  const gaps = partialObjectsComponentGaps(objectsManifest)
  if (gaps.length > 0) {
    const summary = gaps
      .map((g) => `"${g.id}" (failed component(s): ${g.failed_component_ids.join(', ')})`)
      .join(', ')
    messages.push(
      `[object_creation:handoff] ${gaps.length} partial object(s) have unverified/failed component(s) at Stage-5 handoff: ${summary}. ` +
      `Re-run Stage 5 to retry the failed component(s) (up to ${MAX_SPAWN_ATTEMPTS} attempts), or accept the partial result.`
    )
  }

  return messages
}

export function warnIncompleteObjectsAtHandoff(objectsManifest) {
  for (const message of handoffWarningMessages(objectsManifest)) console.warn(message)
}

/**
 * Pure: the finishStageWithEvent options for a non-dispatching Stage-5 exit.
 * `skipped_reason` is carried ONLY on the skipped branch — a completed stage
 * has no reason field at all, which is what distinguishes "all items already
 * done" (re-entry → completed) from "nothing was ever pending"
 * (first entry → skipped).
 */
export function stageFinishOptions({ runDir, anyCreated, skippedReason }) {
  const status = anyCreated ? 'completed' : 'skipped'
  return anyCreated ? { runDir, status } : { runDir, status, skipped_reason: skippedReason }
}

/**
 * Effect: warn on an incomplete handoff (only when real work landed — a stage
 * that never created anything has nothing to hand off), then close the stage
 * and fold the new task/run back into `state`.
 */
export async function finishObjectCreation(state, { runDir, anyCreated, skippedReason, objectsManifest, creatorCalls, reuseOnly = false }) {
  if (anyCreated) warnIncompleteObjectsAtHandoff(objectsManifest)
  const observedCalls = creatorCalls ?? []
  const stageDetails = objectCompletionMode({ creatorCalls: observedCalls, reuseOnly })
  const effectiveCreated = reuseOnly ? false : anyCreated
  const attempt = stageAttemptFor(state.task, 'object_creation')
  const started = state.task.stages.object_creation.started_at
    ? { task: state.task, run: state.run }
    : await beginStageWithEvent(state.task, state.run, 'object_creation', { runDir, stageDetails, attempt })
  const { task, run } = await finishStageWithEvent(
    started.task,
    started.run,
    'object_creation',
    {
      ...stageFinishOptions({ runDir, anyCreated: effectiveCreated, skippedReason }),
      stageDetails,
      attempt,
    },
  )
  return { ...state, task, run }
}
