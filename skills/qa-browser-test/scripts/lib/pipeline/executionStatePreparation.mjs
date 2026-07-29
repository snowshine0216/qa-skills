// skills/qa-browser-test/scripts/lib/pipeline/executionStatePreparation.mjs
// Extracted from pipeline/executionStage.mjs's runExecution (the 2026-07-28
// runExecution decomposition follow-up). Owns everything Stage 6 does before it
// consumes results: failing closed on a v2 run whose frozen manifest is missing,
// reconciling the progress document, and rebuilding the dispatchable + persisted
// scenario views from it.
import { join } from 'node:path'
import { readJson, readJsonOrFailure } from '../../../../../lib/json-io.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
import { assertV2ManifestPresence, hasV2Signal } from '../coverage-contract/v2ManifestGuard.mjs'
import { hasAnyScenarioResult } from '../unit-commit/findingsSummary.mjs'
import { rebuildExecutionScenarios, scenariosFromTaskState } from '../scenario-execution/executionScenarioRebuild.mjs'

const COVERAGE_MANIFEST = 'coverage_execution_manifest.json'

/**
 * I/O: fail closed BEFORE any v2 mutation.
 *
 * Fix A2 (Task 3): reconcileProgress is itself a write, and everything after it builds
 * task.json off what it wrote. A v2 identity signal (the coverage_contract_version: 2
 * marker, or a v2-shaped scenario id already tracked in task.json) without a readable
 * frozen manifest used to fall through to the legacy `depends_on`-array eligibility arm
 * and crash with `TypeError: .every is not a function` (a v2 unit's depends_on is a
 * descriptive STRING, parsed from the **Depends on:** line, not the array `.every()`
 * expects) — or silently mis-track a v2 run as v1.
 *
 * No-op for every true-v1 run (hasV2Signal is false: no marker, no v2-shaped id anywhere)
 * WITHOUT reading the manifest file at all, so v1 dispatch stays byte-identical and adds
 * no new I/O.
 */
export async function assertV2ManifestForRun({ runDir, task, progressText }) {
  const scenarioIds = (task.scenarios || []).map((s) => s.id)
  if (!hasV2Signal({ progressText, scenarioIds })) return

  // Corrupt still normalizes to "absent" for the DECISION — that is deliberate
  // and unchanged. The reason is carried alongside so the typed error can say
  // which of "missing, unreadable, or invalid" it actually hit; a bare catch
  // threw away the path, the byte count and empty-vs-truncated.
  const { value: manifest, failure } = await readJsonOrFailure(join(runDir, COVERAGE_MANIFEST), null)
  assertV2ManifestPresence({ progressText, scenarioIds, manifest, hint: `runDir=${runDir}`, readFailure: failure })
}

/**
 * I/O: the four facts the rest of the stage branches on, read once.
 *
 * Task 7 / Fix A1 (Task 2): the frozen manifest, when present, drives typed-dependency
 * eligibility, artifact-ready emission, failure-triggered expansion, and the v2
 * materialization of the rebuilt scenarios array. `null` for every v1 run — every v2
 * branch is gated behind it being truthy, so v1 dispatch is byte-for-byte unchanged.
 * Read once, up-front, so every use site sees the same value.
 */
async function readExecutionInputs(runDir) {
  const testProgressText = await readProgressTextOrNull(runDir)
  return {
    testProgressText,
    hasProgress: testProgressText !== null,
    hasStructuredScenarios: /(?:^|\n)## Scenarios\s*(?:\n|$)/.test(testProgressText || ''),
    hasResultFiles: await hasAnyScenarioResult(runDir),
    coverageManifest: await readJson(join(runDir, COVERAGE_MANIFEST), null),
  }
}

/**
 * Pure-ish: a run with no progress document is only survivable as a legacy resume —
 * task.json must already carry scenario state or on-disk results. Otherwise Stage 3
 * never completed and there is nothing to dispatch.
 */
function assertProgressOrLegacyResume({ task, hasResultFiles }) {
  if (task.scenarios.length === 0 && !hasResultFiles) {
    throw new Error(
      'test_progress.md is missing — Stage 3 (qa-test-planner) must complete before Stage 6 can dispatch scenarios.',
    )
  }
  console.error('LEGACY_RESUME_NO_TEST_PROGRESS\n  Continuing from task.json scenario state. New scenarios cannot be added.')
}

/**
 * I/O: reconcile the progress document and rebuild both scenario views from it.
 * Returns the task to consume results into, the dispatchable `scenarios`, the run's
 * coverage manifest, its environment context, and whether progress is structured.
 *
 * The v2 guard runs BEFORE reconcileProgress deliberately — see assertV2ManifestForRun.
 */
export async function prepareExecutionState({ task, runDir }) {
  const progressBeforeReconcile = await readProgressTextOrNull(runDir)
  await assertV2ManifestForRun({ runDir, task, progressText: progressBeforeReconcile })

  if (progressBeforeReconcile !== null) {
    const { reconcileProgress } = await import('../progress-tracking/progressReconciler.mjs')
    await reconcileProgress(runDir)
  }

  const { testProgressText, hasProgress, hasStructuredScenarios, hasResultFiles, coverageManifest } =
    await readExecutionInputs(runDir)
  if (!hasProgress) assertProgressOrLegacyResume({ task, hasResultFiles })

  const rebuilt = hasProgress
    ? await rebuildExecutionScenarios({ runDir, task, testProgressText, coverageManifest })
    : { scenarios: scenariosFromTaskState(task), task }

  return {
    task: rebuilt.task,
    scenarios: rebuilt.scenarios,
    coverageManifest,
    hasStructuredScenarios,
    envInfo: await readJson(join(runDir, 'context', 'environment.json'), {}),
  }
}
