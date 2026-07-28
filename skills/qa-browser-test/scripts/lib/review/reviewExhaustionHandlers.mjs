// skills/qa-browser-test/scripts/lib/review/reviewExhaustionHandlers.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the review_exhausted operator-choice flow (Task 5, ADR
// 0024 decision 10 / plan D9) — promptReviewExhaustion emits the spawn
// manifest and waits; grantReviewExhaustionBatch and grantReviewExhaustionWaiver
// apply the operator's "retry_batch" / "proceed_at_risk" choice;
// handleReviewExhausted is the entry point that reads the operator's answer
// and dispatches to the other three. Named reviewExhaustionHandlers.mjs, not
// reviewExhaustion.mjs, to stay distinct from the existing review/
// reviewExhaustion.mjs (decideReviewExhaustion / extractFailingFindings /
// buildWaiverRecord / hashReviewText) that this module calls into.
import { join } from 'node:path'
import { unlink } from 'node:fs/promises'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatDebugEntry, formatProblemEntry } from '../run-context/debugLog.mjs'
import { resetStage, saveState, finishStageWithEvent } from '../run-context/workflowState.mjs'
import { appendSpawnEvent } from '../unit-commit/eventsLogger.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildRubrics } from './reviewRubrics.mjs'
import { decideReviewExhaustion, extractFailingFindings, buildWaiverRecord, hashReviewText } from './reviewExhaustion.mjs'

// Emits the review_exhausted operator-choice spawn manifest and waits (via
// spawnSignal, resumed on the next invocation) for review_exhaustion_result.json.
async function promptReviewExhaustion(opts, { task, reviewResult, findings, resultPath }) {
  const manifestPath = join(opts.runDir, 'spawn_manifest_review_exhaustion.json')
  const spawnManifest = {
    type: 'review_exhausted',
    iteration: task.review_iteration ?? 0,
    score: reviewResult?.rawScore ?? null,
    verdict: reviewResult?.verdict ?? 'UNPARSEABLE',
    findings,
    choices: ['retry_batch', 'proceed_at_risk', 'stop'],
    result_file: resultPath,
  }
  await writeJson(manifestPath, spawnManifest)
  await appendSpawnEvent(opts.runDir, {
    stage: 'review', subagent: 'orchestrator', attempt: task.review_iteration ?? 0,
    manifest_path: manifestPath, timestamp: nowIso(),
  })
  throw spawnSignal(manifestPath)
}

// Grants another full 3-round rewrite batch (operator chose "retry_batch").
async function grantReviewExhaustionBatch(state, opts, priorResult) {
  const { task, run } = state
  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  resetTask = { ...resetTask, review_iteration: 0, review_batches_granted: (task.review_batches_granted ?? 0) + 1 }
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:exhaustion_retry_batch', {
    operator: priorResult?.operator ?? 'unknown',
    batchesGranted: resetTask.review_batches_granted,
  }))
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}

// Persists the audited waiver and completes the review stage (operator chose
// "proceed_at_risk"). Only reached when decideReviewExhaustion already confirmed the
// deterministic gate is clean — only qualitative findings are ever waived here.
async function grantReviewExhaustionWaiver(state, opts, { reviewText, findings, manifest, priorResult }) {
  const { task, run } = state
  const waiver = buildWaiverRecord({
    operator: priorResult?.operator,
    findings,
    manifestHash: manifest?.content_hash ?? null,
    reviewHash: hashReviewText(reviewText || ''),
    timestamp: nowIso(),
  })
  await writeJson(join(opts.runDir, 'review_waiver.json'), waiver)
  await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'review:proceed_at_risk', waiver))
  const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'review', { runDir: opts.runDir })
  return { ...state, task: completedTask, run: completedRun }
}

// review_exhausted operator-choice flow (Task 5, ADR 0024 decision 10 / plan D9).
// Mirrors runProgressApprovalStage's file-signal pattern: emit a spawn manifest describing
// the three choices, then read the operator's answer from review_exhaustion_result.json
// on the next resume. decideReviewExhaustion (reviewExhaustion.mjs) is the pure
// decision core — in particular it re-checks `gateOk` itself, so a deterministic
// violation can never be waived here regardless of what the result file claims.
export async function handleReviewExhausted(state, opts, { reviewText, reviewResult, manifest, gateOk }) {
  const { task } = state
  const skipConfirm = task.flags?.skip_confirm || process.env.QA_BROWSER_SKIP_CONFIRM === 'true'
  const resultPath = join(opts.runDir, 'review_exhaustion_result.json')
  const priorResult = await readJson(resultPath, null)

  const decision = decideReviewExhaustion({ skipConfirm, gateOk, choice: priorResult?.choice ?? null })
  const findings = extractFailingFindings(reviewResult, buildRubrics())

  if (decision.action === 'prompt') {
    return promptReviewExhaustion(opts, { task, reviewResult, findings, resultPath })
  }

  if (decision.action === 'stop') {
    await debugAppend(opts.runDir, formatProblemEntry(nowIso(),
      `review exhausted — stopping (${decision.reason})`,
      'No auto-proceed. Resolve manually (fix the plan, or re-run interactively) before retrying.',
    ))
    throw new Error(`review_exhausted: ${decision.reason}`)
  }

  // Consume the operator's answer. ENOENT is the only benign outcome (already gone on a
  // re-entry); a real failure — EACCES, EBUSY — must propagate. Swallowing it left the
  // answer file on disk to be silently re-consumed on the next resume, with nothing
  // reported anywhere (P1 #374).
  await unlink(resultPath).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })

  return decision.action === 'retry_batch'
    ? grantReviewExhaustionBatch(state, opts, priorResult)
    : grantReviewExhaustionWaiver(state, opts, { reviewText, findings, manifest, priorResult })
}
