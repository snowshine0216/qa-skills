// Task 6 (checklist 3, batch orchestration ergonomics, fix A5/A8) — I/O layer for
// `prep-batch`: deterministically prepare a dispatch batch's prompts/scratch dirs/lane
// plan WITHOUT spending an attempt or appending an event. Reuses, never re-derives:
//   - buildEligibilityInputs / selectEligibleUnits (pipeline/runStage.mjs,
//     coverage-contract/eligibility.mjs) — the SAME predicate runExecution's Stage 6
//     dispatch uses for selection.
//   - buildExecutionRequests (pipeline/runStage.mjs) — the SAME prompt/scratch/lane
//     assembly runExecution's Stage 6 dispatch uses.
//   - resolveLaneAccounts (browser-session/laneAuth.mjs) — informs the record's
//     `lane_mode`; purely informational here. It never gates selection — ensureLanesAuthed
//     is the separate preflight verb that actually blocks a bad lane-account shape before
//     a real dispatch, and this module never calls it.
//
// Idempotent + generation-stable: reconcileFromDisk (unit-commit/reconciler.mjs) runs
// first — the SAME disk-is-source-of-truth reconciliation every other stage already runs
// before it reads task.json (runStage.mjs's main()) — so a unit committed since the last
// prep-batch call is already reflected in task.scenarios' status by the time selection
// runs here. On an already-reconciled run this is a true no-op (no event append, no
// task.json content change beyond its own `updated_at` stamp) — the reason two back-to-back
// calls with nothing new on disk produce a byte-identical prepared_batch.json, and
// `generationFor` (attemptCount-from-events + 1) never bumps: no scenario_start event was
// ever written by this path.
import { join } from 'node:path'
import { readJson, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { mergeConfig, loadDotenv } from '../../../../../lib/env.mjs'
import { loadState } from '../run-context/workflowState.mjs'
import { reconcileFromDisk } from '../unit-commit/reconciler.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { partitionExecutableScenarios } from '../scenario-execution/executableScenarios.mjs'
import { buildExecutionPlan, loadExecBriefing } from '../scenario-execution/scenarioRunner.mjs'
import { selectEligibleUnits } from '../coverage-contract/eligibility.mjs'
import { resolveLaneCount } from '../environment/envParser.mjs'
import { resolveLaneAccounts } from '../browser-session/laneAuth.mjs'
import { laneSessionNames } from '../browser-session/sessionName.mjs'
import { unitResultPath, attemptResultPath, scenarioContainerDir } from '../unit-commit/unitContainer.mjs'
import { hasV2Signal, assertV2ManifestPresence } from '../coverage-contract/v2ManifestGuard.mjs'
import { buildEligibilityInputs, buildExecutionRequests, readProgressTextOrNull } from '../pipeline/runStage.mjs'
import { buildPreparedBatch, validatePreparedBatch } from './preparedBatch.mjs'

// Pure-ish object shaping (no I/O of its own — `testProgressText` is already read): the
// full-bodied scenario list buildExecutionPlan/buildScenarioPrompt need (steps/checks/
// depends_on). Mirrors runExecution's own hasProgress/no-progress split (runStage.mjs)
// MINUS the task.json-repair half (reconcileScenariosWithTask / materializeAndQuarantine):
// prepBatch never persists task.json, so it never needs to REPAIR it — only to read the
// bodies test_progress.md (or, absent that, task.scenarios itself) already carries.
function deriveScenarios({ task, testProgressText }) {
  if (testProgressText === null) {
    return (task.scenarios || []).map((s) => ({ ...s, testable: true, steps: s.steps || [] }))
  }
  const parsed = parseTestProgress(testProgressText)
  const { executable } = partitionExecutableScenarios(parsed.scenarios)
  return executable.map((s) => ({ ...s, testable: true }))
}

// Pure: the output_path a request's result will eventually land at — same fork
// buildScenarioManifest/buildScenarioBatchManifest already apply (scenarioRunner.mjs).
function requestOutputPath(runDir, unitId, generation, parallel) {
  return parallel
    ? attemptResultPath(runDir, 'scenario', unitId, generation)
    : unitResultPath(scenarioContainerDir(runDir, unitId))
}

/**
 * I/O: prepare (and persist) the next dispatch batch for `runDir` — deterministic and
 * idempotent. Never appends an event, never spends an attempt: `generationFor` (from
 * buildEligibilityInputs) reflects prior REAL dispatches only (events.jsonl scenario_start),
 * and this function never writes one.
 *
 * @returns {Promise<{ record: object, path: string, blocked: Map }>}
 */
export async function prepBatch({ runDir }) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    throw new Error('prepBatch: runDir must be a non-empty string')
  }

  // Disk is the source of truth (per-unit rework invariant 2) — same reconcile-on-entry
  // every other stage already runs before reading task.json. A clean run (nothing new to
  // fold in since the last commit) is a true no-op here.
  await reconcileFromDisk(runDir)

  const state = await loadState(runDir, { runId: process.env.RUN_ID || 'unknown', qaPlanPath: '', envs: null })
  const { task, run } = state
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  const envInfo = await readJson(join(runDir, 'context', 'environment.json'), {})
  const invariantsDoc = await readJson(join(runDir, 'invariants.json'), null)
  const testProgressText = await readProgressTextOrNull(runDir)

  // Fix A2 parity (runExecution, Task 3): fail closed on a v2 identity signal without a
  // readable frozen manifest — never silently fall through to the legacy depends_on arm.
  const scenarioIdsForV2Guard = (task.scenarios || []).map((s) => s.id)
  if (hasV2Signal({ progressText: testProgressText, scenarioIds: scenarioIdsForV2Guard })) {
    assertV2ManifestPresence({
      progressText: testProgressText, scenarioIds: scenarioIdsForV2Guard,
      manifest: coverageManifest, hint: `runDir=${runDir}`,
    })
  }

  const scenarios = deriveScenarios({ task, testProgressText })
  const { testable } = buildExecutionPlan(scenarios)
  const { generationFor, evaluate } = await buildEligibilityInputs({ task, runDir, coverageManifest })

  const laneCount = resolveLaneCount(process.env)
  const { selected, blocked } = selectEligibleUnits({
    candidates: testable, evaluate, limit: laneCount > 1 ? laneCount : 1,
  })

  const parallel = laneCount > 1 && selected.length > 0
  const laneSessions = parallel ? laneSessionNames(runDir, Math.min(laneCount, selected.length)) : []
  const briefingText = loadExecBriefing()

  const { entries } = selected.length > 0
    ? await buildExecutionRequests({ run }, {
        runDir, envInfo, invariantsDoc, briefingText, selected, generationFor, parallel, laneSessions,
      })
    : { entries: [] }

  const requests = entries.map((entry) => ({
    unit_id: entry.scenario.id,
    generation: entry.generation,
    lane: entry.laneSession ?? null,
    prompt: entry.prompt,
    output_path: requestOutputPath(runDir, entry.scenario.id, entry.generation, parallel),
    scratch_dir: entry.scratchDir,
  }))

  const laneDecision = resolveLaneAccounts(mergeConfig(process.env, loadDotenv()), laneCount)
  const record = buildPreparedBatch({
    manifestContentHash: coverageManifest?.content_hash ?? null,
    laneMode: laneDecision.mode,
    requests,
  })
  validatePreparedBatch(record)

  const path = join(runDir, 'batches', 'prepared_batch.json')
  await writeJsonAtomic(path, record)
  return { record, path, blocked }
}

/**
 * CLI adapter for runStage.mjs's `prep-batch <runDir>` sub-verb. Prints a summary — path,
 * hashes, counts — NEVER full prompt bodies (they may carry env-derived URLs/usernames via
 * the playwright-cli skill-ref block). Exits 0 on success, 2 on a thrown error (mirrors
 * ensure-lanes-authed's CLI adapter).
 */
export async function runPrepBatchCli({ runDir } = {}) {
  if (typeof runDir !== 'string' || runDir.length === 0) {
    console.error('Usage: runStage.mjs prep-batch <runDir>')
    process.exit(1)
    return
  }
  let result
  try {
    result = await prepBatch({ runDir })
  } catch (err) {
    console.error(`prep-batch: ${err.message}`)
    process.exit(2)
    return
  }
  const { record, path, blocked } = result
  console.log(JSON.stringify({
    path,
    batch_hash: record.batch_hash,
    manifest_content_hash: record.manifest_content_hash,
    lane_mode: record.lane_mode,
    request_count: record.requests.length,
    unit_ids: record.requests.map((r) => r.unit_id),
    blocked_count: blocked.size,
  }, null, 2))
}
