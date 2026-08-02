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
    await promoteClassifierOutput(runDir, stagingPath, { attempt: spawnCount })
  }

  // A manifest on disk is the authoritative signal, so this returns whatever
  // completeFromOutput decided — the completed state, or null meaning seed entries were
  // dropped and another dispatch is owed. It must NOT fall through to the missing-output
  // report: the manifest is demonstrably present here, so that prose would be false (and in
  // the canonical layout objects_to_create is a DIRECTORY, so its filename would be wrong
  // too). completeFromOutput has already recorded its own seed-drop entry and already
  // throws at the cap, so this is otherwise behaviour-identical, and it makes the below-cap
  // path agree with the at-cap path. Leaving the known-bad manifest in place for the
  // re-dispatch is safe: the classifier overwrites it on completion and this arm
  // re-validates from scratch on every entry, so the stage never completes with it.
  // Decision: docs/decisions/2026-07-30-six-open-product-questions.md (#453).
  const output = await readObjectsManifest(runDir)
  if (output) return await completeFromOutput(state, runDir, spawnCount, output)

  await reportOutcome(runDir, missingOutputOutcome(spawnCount))
  return null
}
