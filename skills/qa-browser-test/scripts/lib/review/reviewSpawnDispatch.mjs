// skills/qa-browser-test/scripts/lib/review/reviewSpawnDispatch.mjs
// The v1 review stage's outbound half: assemble the reviewer's prompt from the
// run's artifacts, write the spawn manifest, mark the stage in_progress, and hand
// control to the orchestrator via spawnSignal. Split out of
// review/reviewStage.mjs's runReview, which Slice 3 of the runStage.mjs
// decomposition had relocated verbatim (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/).
//
// This is the terminal step of a fresh review dispatch — it never returns, it
// always throws spawnSignal. The run resumes at reviewResume.mjs's
// resumeFromReviewOutput on the next invocation.
import { join } from 'node:path'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry } from '../run-context/debugLog.mjs'
import { beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { assertStrategyTestRunUsable } from '../../../../../lib/strategy-test/runBinding.mjs'
import { resolveRepoRoot } from '../run-context/repoRoot.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { buildRubrics } from './reviewRubrics.mjs'
import { buildReviewPrompt } from './reviewPromptBuilder.mjs'
import { legacyReviewResultFile } from './shardedReviewStage.mjs'

// The subagent this stage dispatches to. Named once here rather than at the two
// sites that both need it (the manifest's dispatch entry and the spawn event's
// audit record), which previously had to be kept in sync by hand.
// agentTestReviewerQualitativeOnlyClause.test.mjs pins that this is the agent whose
// .agent.md carries the qualitative-only clause.
const REVIEWER_AGENT = 'qa-test-reviewer'

// Pure: the orchestrator spawn manifest for one reviewer dispatch. `outputFile` is
// resolved by the caller through shardedReviewStage.mjs's legacyReviewResultFile —
// the review-result artifact names live in exactly one module
// (repositoryBoundary.test.mjs's ALLOWLIST) and are never spelled here.
export function buildReviewSpawnManifest({ prompt, outputFile }) {
  return {
    requests: [
      buildDispatchRequest({
        agentName: REVIEWER_AGENT,
        args: {
          label: 'test-plan-review',
          task: prompt,
          output_file: outputFile,
          output_format: 'markdown',
        },
      }),
    ],
  }
}

// I/O: dispatch a fresh reviewer spawn. Always throws spawnSignal — the return type
// is `never`. Order is load-bearing: the manifest is on disk before the stage is
// marked in_progress and before the spawn event is appended, so a crash between any
// two steps leaves a resumable run rather than a stage claiming an attempt whose
// manifest was never written.
//
// `attempts` is the count BEFORE this dispatch (reviewSpawnBudget.mjs's
// reviewSpawnAttempts), so the recorded attempt number is attempts + 1.
export async function dispatchReviewSpawn(state, opts, { manifest, qaPlanText, iteration, attempts }) {
  const { task, run } = state

  const testPlanMd = (await readProgress(opts.runDir)).assembledText
  const objectsToCreate = await readObjectsManifest(opts.runDir)
  const strategyTestRunDir = await assertStrategyTestRunUsable(run, { repoRoot: resolveRepoRoot(), stage: 'review' })

  const rubrics = buildRubrics()
  const prompt = buildReviewPrompt({
    testPlanText: testPlanMd, rubrics, objectsToCreate, strategyTestRunDir,
    manifest, sourcePlanText: qaPlanText,
  })

  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:dispatch', {
    rubricCount: rubrics.length,
    iteration,
    coverageContractV2: !!manifest,
  }))

  const manifestPath = join(opts.runDir, 'spawn_manifest_review.json')
  await writeJson(manifestPath, buildReviewSpawnManifest({
    prompt, outputFile: legacyReviewResultFile(opts.runDir),
  }))

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'review', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'review', subagent: REVIEWER_AGENT,
    attempt: attempts + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })

  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
