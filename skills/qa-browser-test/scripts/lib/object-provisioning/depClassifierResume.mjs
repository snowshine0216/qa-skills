// skills/qa-browser-test/scripts/lib/object-provisioning/depClassifierResume.mjs
// The in_progress arm of the dependency_classification stage: promote whatever
// qa-dep-classifier staged, decide whether it finished the stage, and otherwise put the
// run back in line for another dispatch. Split out of
// object-provisioning/dependencyClassificationStage.mjs's runDependencyClassification,
// which Slice 4 of the runStage.mjs decomposition had relocated verbatim (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/).
import { existsSync } from 'node:fs'
import { nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { appendAgentCompleteEvent } from '../unit-commit/eventsLogger.mjs'
import { finishStageWithEvent } from '../run-context/workflowState.mjs'
import { readObjectsManifest } from './objectsManifest.mjs'
import { promoteClassifierOutput, classifierStagingOutputPath } from './classifierPromotion.mjs'
import { missingOutputOutcome, droppedSeedOutcome } from './depClassifierSpawnBudget.mjs'
import { readNormalizedSeed, seedPreservationVerdict, writeSeedAuditReport } from './depClassifierSeedAudit.mjs'

// Records a budget outcome's operator-facing prose, then throws when the budget is
// spent. Returning normally means another dispatch is owed. The debug entry is written
// on BOTH sides — an exhausted stage is exactly the one an operator will read the log of.
async function reportOutcome(runDir, outcome) {
  await debugAppend(runDir, formatProblemEntry(nowIso(), outcome.problem, outcome.remedy))
  if (outcome.exhausted) throw new Error(outcome.problem)
}

/**
 * The stage-completing half: the objects manifest exists, so decide whether it is one
 * the stage may complete on. Returns the completed state, or null when the seed check
 * rejected it and another dispatch is owed.
 *
 * `spawnCount` is this attempt's number, not the next one — it was read from disk before
 * this invocation appended anything, so the agent_complete event below pairs with the
 * spawn event of the dispatch that produced this very output (Phase 4c, B2 item 3). That
 * pairing is what lets cost-tracker bracket qa-dep-classifier's real working window; the
 * stage's own start/end span resume-to-resume wall clock and include operator idle.
 *
 * agent_complete is appended BEFORE the seed verdict on purpose: the subagent did finish,
 * whether or not what it produced is acceptable.
 */
async function completeFromOutput(state, runDir, spawnCount, output) {
  await appendAgentCompleteEvent(runDir, {
    stage: 'dependency_classification', attempt: spawnCount, timestamp: nowIso(),
  })

  const seed = await readNormalizedSeed(runDir)
  const verdict = seedPreservationVerdict(seed, output)
  if (!verdict.preserved) {
    await reportOutcome(runDir, droppedSeedOutcome(spawnCount, verdict.message))
    return null
  }

  await writeSeedAuditReport(runDir, seed, output, state.task.run_id || 'UNKNOWN')
  const { task, run } = await finishStageWithEvent(state.task, state.run, 'dependency_classification', { runDir })
  return { ...state, task, run }
}

/**
 * Returns the completed state when this resume finished the stage, or null when another
 * dispatch is owed. Throws once the spawn budget is spent.
 */
export async function resumeDepClassifier(state, runDir, spawnCount) {
  // Task 8 (run-dir-sharding, Increment 2 activation): the qa-dep-classifier subagent
  // writes its raw output to a staging file, never to objects_to_create/ directly (see
  // depClassifierBuilder.mjs). Promote it into the canonical store BEFORE reading —
  // installObjectsManifest is idempotent for an identical re-promotion (e.g. a crash
  // between a prior promotion succeeding and its staging cleanup), so a legitimate
  // resume never needs updateObjectsManifest here; a genuinely conflicting staged
  // aggregate throws and leaves the staging file for diagnosis, same as any other
  // hard failure in this stage.
  const stagingPath = classifierStagingOutputPath(runDir)
  if (existsSync(stagingPath)) {
    await promoteClassifierOutput(runDir, stagingPath)
  }

  const output = await readObjectsManifest(runDir)
  if (output) {
    const completed = await completeFromOutput(state, runDir, spawnCount, output)
    if (completed) return completed
    // Seed entries were dropped — fall through to re-emit a fresh spawn manifest. The
    // re-dispatched classifier overwrites the manifest on completion, and this arm
    // re-validates from scratch on every entry, so leaving the known-bad manifest in
    // place until then is safe: the stage never completes with it.
    //
    // The fall-through also reaches the missing-output report below, whose prose says the
    // manifest is absent when it is not. Long-standing behavior, pinned as such by
    // test/object-provisioning/dependencyClassificationStageOrdering.test.mjs (O3) rather
    // than quietly changed inside a decomposition.
  }

  await reportOutcome(runDir, missingOutputOutcome(spawnCount))
  return null
}
