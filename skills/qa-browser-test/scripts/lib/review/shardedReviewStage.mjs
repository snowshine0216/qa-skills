// I/O boundary: the coverage-contract v2 review stage (Task 14, Increment 3 —
// "Add structured per-shard qualitative review"). Mirrors progressPlanningStage.mjs's
// shape (Task 13): one independent request per target this round, dispatched in ONE
// combined spawn manifest; resume settles whatever is staged; the stage completes
// only once every target is satisfied. Unlike test_plan, review targets are never
// checked out for editing — each target's CURRENT bytes are read-only ground truth;
// only the REVIEWER's JSON verdict is staged and, once validated, promoted.
//
// Reviews do NOT mutate progress — see plan-shared-context.md: "reviewers stage JSON
// results under .staging/, and validated results land in reviews/test-plan/." Only a
// PASS is ever promoted to reviews/test-plan/<target>.json (canonical, lean JSON); a
// FAIL is consumed immediately into a rewriteRequest/feedback and never persisted as
// canonical — this keeps "canonical result exists and its hashes match" an unambiguous
// reuse signal (see the "settle + reuse" tests).
//
// Three separate counters, read straight off the append-only events log, never
// cross-consuming each other's budget:
//   - planner attempt        (progressPlanningStage.mjs's own MAX_PLANNER_ATTEMPTS —
//                              this module never touches it)
//   - review dispatch attempt (MAX_REVIEW_DISPATCH_ATTEMPTS, per TARGET per DIGEST —
//                              `review_dispatched` events filtered by target_id AND
//                              target_sha256, so a content change resets the budget)
//   - review round            (MAX_REVIEW_ROUNDS_PER_SHARD, per SHARD per operator-
//                              granted batch — `review_rewrite_requested` events
//                              filtered by shard_id; Task 14 does not yet build the
//                              operator-granted-batch reset itself — see the task
//                              report's Escalation section)
//
// Rewrite budgets remain scoped to review origin, independently of gate/user requests.

import { computeDescriptionRewriteId } from '../test-plan/checkpointDescriptionRewrite.mjs'
import { readFile, unlink, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalLeanJson } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeFileAtomic, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { readEvents, appendReviewDispatchedEvent, appendReviewRewriteRequestedEvent } from '../unit-commit/eventsLogger.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsRepository.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { localApplicableRubrics, headerApplicableRubrics } from './reviewRubrics.mjs'
import { buildLocalReviewRequest, buildHeaderReviewRequest } from './reviewPromptBuilder.mjs'
import {
  validateShardReviewResult, classifyHeaderBlock, aggregateReviewReport,
} from './shardReviewResult.mjs'
import { computeRewriteRequestId, sortUnitIdsInShardOrder } from '../pipeline/progressPlanningStage.mjs'
import { countRewriteRoundsFor, findActiveRewriteEvent, rewriteRequestFromEvent } from '../unit-commit/rewriteRequestEvents.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { harvestReviewerUsage } from '../run-reporting/usageHarvest.mjs'
const LEGACY_REVIEW_RESULT_FILENAME = 'review_result.md'
const REVIEWS_DIRNAME = 'reviews'
const TARGET_FAMILY_DIRNAME = 'test-plan'
const STAGING_DIRNAME = '.staging'
const HEADER_TARGET_ID = 'header'

// Global constraint: "hard staged reviewer-result ceiling 32 KiB UTF-8".
export const HARD_STAGED_REVIEW_CEILING_BYTES = 32 * 1024
// "review dispatch attempt (max 3 to obtain valid JSON for one digest)".
const MAX_REVIEW_DISPATCH_ATTEMPTS = 3
// "review round (max 3 valid FAIL rewrites per operator-granted batch)".
const MAX_REVIEW_ROUNDS_PER_SHARD = 3
// This module's origin tag for every `review_rewrite_requested` event it
// persists — see unit-commit/rewriteRequestEvents.mjs and this module's own
// top doc comment (Task 15 post-review fix, Important 2).
const REVIEW_ORIGIN = 'review'

function spawnSignal(manifestPath) {
  return Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath })
}
/**
 * Pure: the on-disk path a v1 run's root review dispatch/resume/final-report
 * snapshot logic should target — `join(runDir, 'review_result.md')`. Centralizes
 * the legacy literal here (this module owns BOTH the legacy and the v2 review-
 * result artifact names — repositoryBoundary.test.mjs's ALLOWLIST accordingly),
 * mirroring progressRepository.mjs's `legacyPlannerOutputFile` — the v1 review
 * branch calls this instead of embedding the literal filename itself.
 */
export function legacyReviewResultFile(runDir) {
  return runDir ? join(runDir, LEGACY_REVIEW_RESULT_FILENAME) : LEGACY_REVIEW_RESULT_FILENAME
}

function reviewsDir(runDir) {
  return join(runDir, REVIEWS_DIRNAME, TARGET_FAMILY_DIRNAME)
}
function reviewStagingDir(runDir) {
  return join(runDir, STAGING_DIRNAME, REVIEWS_DIRNAME, TARGET_FAMILY_DIRNAME)
}

/** Pure: the v2 derived human-readable summary path (`reviews/test-plan/review_result.md`). */
export function reviewResultSummaryFile(runDir) {
  return join(reviewsDir(runDir), LEGACY_REVIEW_RESULT_FILENAME)
}

function canonicalReviewResultFile(runDir, targetId) {
  return join(reviewsDir(runDir), `${targetId}.json`)
}
function stagedReviewResultFile(runDir, targetId) {
  return join(reviewStagingDir(runDir), `${targetId}.json`)
}

// I/O: OBJECTS_MISSING -> null; every other objects-repository error propagates.
// Mirrors progressPlanningStage.mjs's own loadObjectsOrNull.
async function loadObjectsOrNull(runDir) {
  try {
    return await readObjectsManifest(runDir)
  } catch (error) {
    if (error.code === 'OBJECTS_MISSING') return null
    throw error
  }
}

// I/O: every already-loaded context this stage's prompts/fingerprints are built
// from. Throws if there is no coverage manifest (v1 has no review targets to
// build here at all) or if the progress store is not canonical/sharded (a v2 run
// always is, by the time test_plan has completed — a non-sharded result here is
// a genuine caller-contract violation, not a legitimate state to paper over).
async function loadReviewInputs(runDir) {
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (!coverageManifest) {
    throw new Error(`runShardedReviewStage: no coverage_execution_manifest.json under ${runDir} — this stage is v2-only`)
  }
  const progress = await readProgress(runDir)
  if (progress.format !== 'sharded') {
    throw new Error(`runShardedReviewStage: progress under ${runDir} is not canonical/sharded (format: ${progress.format}) — test_plan must complete first`)
  }
  const qaPlanText = await readFile(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)
  const envInfo = await readJson(join(runDir, 'context', 'environment.json'), {})
  const objects = await loadObjectsOrNull(runDir)
  return { coverageManifest, progress, parsedPlan, envInfo, objects }
}

// Pure: strict equality of the six flat input_hashes fields.
function hashesMatch(a, b) {
  if (!a || !b) return false
  return ['target_sha256', 'header_sha256', 'manifest_slice_sha256', 'source_slice_sha256', 'objects_slice_sha256', 'rubric_sha256', 'checkpoint_presentation_sha256']
    .every((key) => a[key] === b[key])
}

// Pure: strict equality of a target descriptor ({kind:'header'} or {kind:'shard',shard_id}).
function targetsMatch(a, b) {
  return !!a && !!b && a.kind === b.kind && a.shard_id === b.shard_id
}

// I/O: read + interpret whatever is currently canonical/staged for one target
// against `built` (the freshly computed prompt + expected input_hashes for its
// CURRENT content). Never mutates progress; only ever reads/writes under
// reviews/test-plan/ and .staging/reviews/test-plan/.
async function settleTarget(runDir, targetId, expectedTarget, built, validateContext) {
  const canonicalPath = canonicalReviewResultFile(runDir, targetId)
  const canonicalExisting = await readJson(canonicalPath, null)
  if (canonicalExisting && canonicalExisting.verdict === 'PASS' && hashesMatch(canonicalExisting.input_hashes, built.inputHashes)) {
    return { decision: 'satisfied', result: canonicalExisting }
  }

  const stagingPath = stagedReviewResultFile(runDir, targetId)
  if (!existsSync(stagingPath)) return { decision: 'pending' }

  const stagedText = await readFile(stagingPath, 'utf8')
  const stagedBytes = Buffer.byteLength(stagedText, 'utf8')
  if (stagedBytes > HARD_STAGED_REVIEW_CEILING_BYTES) {
    await debugAppend(runDir, formatProblemEntry(nowIso(),
      `review target "${targetId}" staged result is ${stagedBytes} bytes — over the ${HARD_STAGED_REVIEW_CEILING_BYTES}-byte staged-result ceiling`,
      'Left in staging — this consumes a review-dispatch attempt but produces no rewrite feedback.'))
    return { decision: 'pending' }
  }

  let parsed
  try {
    parsed = JSON.parse(stagedText)
  } catch {
    return { decision: 'pending' }
  }

  if (!targetsMatch(parsed?.target, expectedTarget)) return { decision: 'pending' }

  const validated = validateShardReviewResult(parsed, validateContext)
  if (!validated.ok) return { decision: 'pending' }

  if (!hashesMatch(validated.result.input_hashes, built.inputHashes)) return { decision: 'pending' }

  await harvestReviewerUsage({ runDir, targetId, stagedPath: stagingPath })

  if (validated.result.verdict === 'PASS') {
    await writeFileAtomic(canonicalPath, canonicalLeanJson(validated.result))
    await unlink(stagingPath)
    return { decision: 'passed', result: validated.result }
  }

  await unlink(stagingPath)
  return { decision: 'failed', result: validated.result }
}

// Pure: human-readable rewrite feedback from a FAILED local result's findings —
// the local analog of reviewRubrics.mjs's v1 buildRewriteFeedback, over the v2
// discriminated-union findings shape instead of the v1 {[rubricId]: message} map.
function buildLocalRewriteFeedback(findings) {
  const lines = ['## Review Feedback (structured review — FAIL)', '', '### Failing Criteria', '']
  for (const f of findings) lines.push(`**${f.rubric_id}**: ${f.message}`)
  return lines.join('\n')
}

// Pure — no I/O, so no reason for this to be async.
function attemptCountFor(events, targetId, targetSha256) {
  return events.filter((e) => e.kind === 'review_dispatched' && e.target_id === targetId && e.target_sha256 === targetSha256).length
}

async function writeSummary(runDir, headerResult, shardResults) {
  const reportMd = aggregateReviewReport({ headerResult, shardResults })
  await writeFileAtomic(reviewResultSummaryFile(runDir), reportMd)
}

// I/O: settle every shard against its freshly-built review request. Returns two
// parallel Maps (shardId -> built request, shardId -> settle decision) — split
// out so the caller can make ONE pass to build prompts/hashes and a SEPARATE
// pass to interpret decisions, without recomputing either.
async function settleAllShards(runDir, progress, { coverageManifest, parsedPlan, objects, localRubrics, strategyTestRunDir, knownShardIds }) {
  const built = new Map()
  const settled = new Map()
  for (const shard of progress.shards) {
    const req = buildLocalReviewRequest({
      shard: { id: shard.id, unitIds: shard.unit_ids, text: shard.text },
      checkpointPresentation: progress.checkpointPresentation, headerText: progress.headerText, manifest: coverageManifest, parsedPlan, objects, rubrics: localRubrics, strategyTestRunDir,
    })
    built.set(shard.id, req)
    settled.set(shard.id, await settleTarget(
      runDir, shard.id, { kind: 'shard', shard_id: shard.id }, req, { shardUnitIds: shard.unit_ids, knownShardIds, checkpointPresentationSha256: progress.checkpointPresentationSha256,
        shardCheckIds: coverageManifest.checks.filter((c) => shard.unit_ids.includes(c.unit_id)).map((c) => c.check_id) },
    ))
  }
  return { built, settled }
}

// I/O: turn one FRESHLY-settled FAIL into a persisted rewriteRequest, enforcing
// the review-round budget. Throws when the budget is already exhausted (mirrors
// progressPlanningStage.mjs's own attempt-exhaustion throw).
async function emitRewriteRequestForFailure(runDir, shard, built, findings, events) {
  const roundCount = countRewriteRoundsFor(events, shard.id, REVIEW_ORIGIN)
  if (roundCount >= MAX_REVIEW_ROUNDS_PER_SHARD) {
    const msg = `review stage: shard "${shard.id}" failed review ${roundCount} time(s) — exhausted the ${MAX_REVIEW_ROUNDS_PER_SHARD}-round rewrite budget for this batch.`
    await debugAppend(runDir, formatProblemEntry(nowIso(), msg, 'An operator must grant a new batch before this shard can be reviewed again.'))
    throw new Error(msg)
  }
  const reviewRound = roundCount + 1
  const allowedUnitIds = sortUnitIdsInShardOrder(shard.unit_ids, shard.unit_ids)
  const feedback = buildLocalRewriteFeedback(findings)
  const baseShardSha256 = built.inputHashes.target_sha256
  const descriptions = findings.filter((f) => f.rewrite_target === 'description')
  const typed = descriptions.length ? { rewriteTarget: 'description', basePresentationSha256: built.inputHashes.checkpoint_presentation_sha256,
    checkIds: [...new Set(descriptions.flatMap((f) => f.check_ids))] } : {}
  const requestId = descriptions.length ? computeDescriptionRewriteId({ shardId: shard.id, allowedUnitIds, feedback, reviewRound, baseShardSha256, ...typed })
    : computeRewriteRequestId({ shardId: shard.id, allowedUnitIds, feedback, reviewRound, baseShardSha256 })
  await appendReviewRewriteRequestedEvent(runDir, {
    requestId, shardId: shard.id, allowedUnitIds, feedback, reviewRound, baseShardSha256, ...typed, requestedBy: REVIEW_ORIGIN, timestamp: nowIso(),
  })
  return { requestId, shardId: shard.id, allowedUnitIds, feedback, reviewRound, baseShardSha256, ...typed, requestedBy: REVIEW_ORIGIN }
}

// I/O: interpret every shard's settle decision — sorts each shard into exactly
// one bucket: still needs dispatch (dispatchTargets), awaiting an already-issued
// rewrite / freshly failed this call (rewriteRequests), or decided (pushed onto
// shardResultsForReport, PASS or FAIL alike).
async function processShardSettlements(runDir, progress, { built, settled }, events) {
  const dispatchTargets = []
  const rewriteRequests = []
  const shardResultsForReport = []

  for (const shard of progress.shards) {
    const decision = settled.get(shard.id)
    const req = built.get(shard.id)

    if (decision.decision === 'pending') {
      const activeRewrite = findActiveRewriteEvent(events, shard.id, req.inputHashes.target_sha256, REVIEW_ORIGIN, progress.checkpointPresentationSha256)
      if (activeRewrite && (activeRewrite.rewrite_target !== 'description' || activeRewrite.base_presentation_sha256 === progress.checkpointPresentationSha256)) {
        rewriteRequests.push(rewriteRequestFromEvent(activeRewrite))
      } else {
        dispatchTargets.push({ id: shard.id, built: req })
      }
      continue
    }

    shardResultsForReport.push(decision.result)
    if (decision.decision === 'failed') {
      // Guard against a stale late-writer: settleTarget already unlinked the
      // staged file it just parsed, but if this exact digest ALREADY has an
      // active rewrite event (e.g. a duplicate/retried subagent write landed on
      // the same staging path after round N was already recorded for it), that
      // round is not new — re-surface the EXISTING request rather than burning
      // a second round for a digest that was already handled. Without this, a
      // late duplicate write could silently double-consume the round budget.
      const alreadyActive = findActiveRewriteEvent(events, shard.id, req.inputHashes.target_sha256, REVIEW_ORIGIN, progress.checkpointPresentationSha256)
      rewriteRequests.push(alreadyActive && (alreadyActive.rewrite_target !== 'description' || alreadyActive.base_presentation_sha256 === progress.checkpointPresentationSha256)
        ? rewriteRequestFromEvent(alreadyActive)
        : await emitRewriteRequestForFailure(runDir, shard, req, decision.result.findings, events))
    }
  }

  return { dispatchTargets, rewriteRequests, shardResultsForReport }
}

// I/O: dispatch every still-pending target in ONE combined spawn manifest —
// enforces the per-digest review-dispatch-attempt budget, persists a
// review_dispatched event per target, saves stage state, then throws the
// SpawnSignal every other stage handler throws for the caller to propagate.
async function dispatchPendingTargets(state, opts, dispatchTargets, events) {
  const { task, run } = state
  const runDir = opts.runDir

  // No content to pre-seed (a review target's output is reviewer-authored from
  // scratch, unlike a checked-out progress shard) — but the dispatched subagent
  // still needs a guaranteed-existing directory to write its output_file into.
  await mkdir(reviewStagingDir(runDir), { recursive: true })

  const requests = []
  for (const dt of dispatchTargets) {
    const targetSha256 = dt.built.inputHashes.target_sha256
    const attemptCount = attemptCountFor(events, dt.id, targetSha256)
    if (attemptCount >= MAX_REVIEW_DISPATCH_ATTEMPTS) {
      const msg = `review stage: target "${dt.id}" failed after ${attemptCount} review-dispatch attempt(s) for digest ${targetSha256.slice(0, 12)} — missing/invalid staged JSON at ${stagedReviewResultFile(runDir, dt.id)}`
      await debugAppend(runDir, formatProblemEntry(nowIso(), msg, 'Subagent failed to produce a valid structured review result.'))
      throw new Error(msg)
    }
    requests.push({
      target_id: dt.id,
      attempt: attemptCount + 1,
      targetSha256,
      request: {
        ...buildDispatchRequest({
          agentName: 'qa-test-reviewer',
          args: { label: `test-plan-review-${dt.id}`, task: dt.built.prompt, output_file: stagedReviewResultFile(runDir, dt.id), output_format: 'json' },
        }),
        target_id: dt.id,
      },
    })
  }

  const manifest = { requests: requests.map((r) => r.request) }
  const manifestPath = join(runDir, 'spawn_manifest_review.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'review', { runDir })
  for (const r of requests) {
    await appendReviewDispatchedEvent(runDir, { attempt: r.attempt, targetId: r.target_id, targetSha256: r.targetSha256, manifestPath, timestamp: nowIso() })
  }
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

/**
 * I/O: the coverage-contract v2 review stage — one independent request per
 * pending target (the shared header, plus every progress shard), dispatched in
 * ONE combined spawn manifest; resume settles whatever staged JSON exists.
 *
 * @param {{ taskPath: string, runPath: string, task: object, run: object }} state
 * @param {{ runDir: string }} opts
 * @returns {Promise<{status:'passed', reviewFiles:string[]} | {status:'rewrite_required', rewriteRequests:object[]} | {status:'blocked', classification:string, findings:object[]}>}
 */
export async function runShardedReviewStage(state, opts) {
  const runDir = opts.runDir
  const { coverageManifest, progress, parsedPlan, envInfo, objects } = await loadReviewInputs(runDir)
  const events = await readEvents(runDir)
  const strategyTestRunDir = state.run.strategy_test_run_dir

  // Header first — a header FAIL blocks immediately and must never even look at
  // shards ("never resets planner shards or regenerates identical header content").
  const headerBuilt = buildHeaderReviewRequest({
    checkpointPresentation: progress.checkpointPresentation, headerText: progress.headerText, manifest: coverageManifest, envInfo, objects, rubrics: headerApplicableRubrics(), strategyTestRunDir,
  })
  const headerSettled = await settleTarget(runDir, HEADER_TARGET_ID, { kind: 'header' }, headerBuilt, {})
  if (headerSettled.decision === 'failed') {
    return { status: 'blocked', classification: classifyHeaderBlock(headerSettled.result.findings), findings: headerSettled.result.findings }
  }

  const knownShardIds = progress.shards.map((s) => s.id)
  const shardState = await settleAllShards(runDir, progress, {
    coverageManifest, parsedPlan, objects, localRubrics: localApplicableRubrics(), strategyTestRunDir, knownShardIds,
  })
  const { dispatchTargets, rewriteRequests, shardResultsForReport } = await processShardSettlements(runDir, progress, shardState, events)
  if (headerSettled.decision === 'pending') dispatchTargets.unshift({ id: HEADER_TARGET_ID, built: headerBuilt })

  const headerResultForReport = headerSettled.decision === 'pending' ? null : headerSettled.result
  await writeSummary(runDir, headerResultForReport, shardResultsForReport)

  if (dispatchTargets.length > 0) {
    return await dispatchPendingTargets(state, opts, dispatchTargets, events)
  }
  if (rewriteRequests.length > 0) {
    return { status: 'rewrite_required', rewriteRequests }
  }
  const reviewFiles = [
    reviewResultSummaryFile(runDir),
    canonicalReviewResultFile(runDir, HEADER_TARGET_ID),
    ...progress.shards.map((s) => canonicalReviewResultFile(runDir, s.id)),
  ]
  return { status: 'passed', reviewFiles }
}
