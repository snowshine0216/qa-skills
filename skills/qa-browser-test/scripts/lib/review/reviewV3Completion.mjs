// skills/qa-browser-test/scripts/lib/review/reviewV3Completion.mjs
// The enforced-coverage-contract-v3 short-circuit of the review stage, split out
// of review/reviewStage.mjs's runReview (which Slice 3 of the runStage.mjs
// decomposition had relocated verbatim — see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). It is the FIRST
// thing runReview does after the already-completed check, and it either
// completes the stage outright or hands control back untouched.
//
// Enforced v3 is a validated, digest-bound machine contract; Stage 3 did not
// generate editable planner prose, so the legacy qualitative plan-review loop has
// no artifact to review. The explicit user approval stage is preserved (it is a
// separate stage); only this reviewer stage completes deterministically.
//
// assertV3RolloutMode comes from coverage-contract/v3RolloutGuard.mjs rather than
// from the entrypoint that used to hold it — see that module's own header for why
// importing pipeline/runStage.mjs back is not an option here.
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { assertV3ManifestIntegrity } from '../coverage-contract/v3ManifestIntegrity.mjs'
import { assertV3RolloutMode } from '../coverage-contract/v3RolloutGuard.mjs'
import { traceAssertionGate } from '../trace/gateTrace.mjs'
import { deterministicIntegrityReviewMode } from '../trace/stageExecutionMode.mjs'

// Pure: is this frozen manifest an enforced coverage-contract v3 one? A v1 run has
// no manifest at all (null) and a v2 run declares version 2 — both answer false and
// fall through to the qualitative review loop. Deliberately an exact `=== 3` on the
// declared version, never a truthiness or `>= 3` test: an unknown future version
// must NOT silently inherit v3's "skip the reviewer entirely" behavior.
export function isEnforcedV3Manifest(manifest) {
  return manifest?.coverage_contract_version === 3
}

// I/O: read the run's frozen coverage manifest and, when it is an enforced v3 one,
// complete the review stage deterministically. Returns the new state on that path,
// or null to mean "not a v3 run — carry on with the ordinary review flow", which is
// what keeps the caller a two-line delegation rather than a branch.
//
// Order is load-bearing: the rollout-mode guard runs BEFORE the manifest-integrity
// check, so a run whose v3 rollback is active fails on the rollback rather than on
// whatever the integrity check would have said about a manifest it should not be
// reading in the first place.
export async function completeV3ReviewIfEnforced(state, opts) {
  const { task, run } = state
  const frozenManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  if (!isEnforcedV3Manifest(frozenManifest)) return null

  const stageDetails = deterministicIntegrityReviewMode()
  const started = await beginStageWithEvent(task, run, 'review', {
    runDir: opts.runDir,
    stageDetails,
  })

  try {
    await traceAssertionGate(opts.runDir, {
      stage: 'review', gate: 'v3_rollout_mode', assert: () => assertV3RolloutMode(),
    })
    await traceAssertionGate(opts.runDir, {
      stage: 'review', gate: 'v3_manifest_integrity', assert: () => assertV3ManifestIntegrity(frozenManifest),
    })
  } catch (error) {
    await finishStageWithEvent(started.task, started.run, 'review', {
      runDir: opts.runDir,
      stageDetails,
    })
    throw error
  }
  const { task: completedTask, run: completedRun } = await finishStageWithEvent(
    started.task,
    started.run,
    'review',
    { runDir: opts.runDir, stageDetails },
  )
  return { ...state, task: completedTask, run: completedRun }
}
