// skills/qa-browser-test/scripts/lib/environment/profileCollectionResume.mjs
// The profile_collection stage's resume check, split out of
// environment/profileCollectionStage.mjs's runProfileCollection under the
// qa-browser-test size ratchet.

import { join } from 'node:path'
import { fileExists } from '../../../../../lib/json-io.mjs'
import { finishStageWithEvent } from '../run-context/workflowState.mjs'

/**
 * I/O: a tri-state answer to "has this stage already been served?". `null` means fall
 * through and do the work.
 *
 * The status is checked first and the ARTIFACT second: an in_progress stage whose
 * profiles_snapshot.json is absent falls through and re-dispatches rather than
 * completing, so the status alone never stands in for the snapshot. Pinned by
 * profileCollectionStageOrdering.test.mjs's Q2 and Q3.
 */
export async function resolveProfileCollectionResume(state, opts) {
  const { task, run } = state
  if (task.stages.profile_collection?.status !== 'in_progress') return null

  const snapshotExists = await fileExists(join(opts.runDir, 'profiles_snapshot.json'))
  if (!snapshotExists) return null

  const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'profile_collection', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}
