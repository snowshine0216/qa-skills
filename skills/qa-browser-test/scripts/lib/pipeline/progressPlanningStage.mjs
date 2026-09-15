// I/O boundary: the coverage-contract v2 test_plan stage's wave/resume state
// machine (Task 13, Increment 3 — "Build bounded shard context and resumable
// planner waves"). Owns exactly what runStage.mjs's old single-monolith v2
// branch used to own — dispatch, resume, retry-budget, completion — but at
// SHARD granularity instead of one whole-document spawn. Per the plan: "Task
// 13 REPLACES that branch with a narrow call to your new
// runProgressPlanningStage; do NOT add the state machine to runStage.mjs
// itself." V1 (no coverage manifest) is untouched — it stays on the existing
// monolithic builder path, now in test-plan/testPlanV1Dispatch.mjs.
//
// Design (see plan-shared-context.md Global Constraints — "Progress
// descriptors deliberately do not store live content digests" and "No
// mutable shard-state sidecar is introduced"): a shard's dispatch state is
// derived, never stored. A shard is PENDING when its current canonical text
// is byte-identical to a freshly-rendered scaffold (progressLayout.mjs's
// partitionProgressUnits, the SAME renderer initializeProgressStore used to
// construct it) — i.e. no planner edit has landed yet. Per-shard (or, for a
// rewrite dispatch, per-requestId) attempt counting reads straight off the
// append-only events log (eventsLogger.mjs) — 'spawn' events keyed by
// unit_id=shardId for the base wave, 'planner_rewrite_dispatched' events
// keyed by id=requestId for a rewrite wave. Every wave writes ONE combined
// spawn manifest (one independent dispatch request per pending shard, each
// targeting its own preseeded staging checkout path) and throws the same
// `{ type: 'SpawnSignal', manifestPath }` shape every other stage throws, so
// pipeline/stageHandlerRun.mjs's runStageHandler catch handles it unchanged.

import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, finishStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { appendEvent, appendSpawnEvent, appendReviewRewriteRequestedEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import {
  initializeProgressStore, validateCanonicalProgress, checkoutProgressShard, promoteProgressShard,
} from '../progress-tracking/progressStore.mjs'
import { partitionProgressUnits } from '../progress-tracking/progressLayout.mjs'
import { DEFAULT_PROGRESS_POLICY } from '../progress-tracking/progressPolicy.mjs'
import { renderUnitScaffold } from '../test-plan/progressScaffold.mjs'
import { buildShardContext } from '../test-plan/shardContext.mjs'
import { parseQaPlan } from '../test-plan/parseQaPlan.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsRepository.mjs'
import { buildDispatchRequest } from '../../../../../lib/dispatchEnvelope.mjs'
import { harvestStagedUsage } from '../run-reporting/usageHarvest.mjs'

// Global constraint: "three planner attempts" (rewrite requests) / mirrors
// stageLimits.mjs's MAX_SPAWN_ATTEMPTS for the base wave — kept a local
// constant because it is a planner-attempt budget that merely shares a value
// with the spawn cap, not the same limit.
const MAX_PLANNER_ATTEMPTS = 3
function spawnSignal(manifestPath) {
  return Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath })
}

// Duplicates progressStore.mjs's private shardCheckoutPath formula — that
// function is not exported (checkout/promote own the staging boundary), and
// this module must be able to PEEK at a shard's staging file without ever
// calling checkoutProgressShard speculatively (checkout unconditionally
// overwrites staging with the current canonical bytes — see settleStagedShard
// below for why that must never happen before we know staging is worth
// preserving).
function shardStagingPath(runDir, shardId) {
  return join(runDir, '.staging', 'test_progress', `${shardId}.md`)
}

// I/O: OBJECTS_MISSING -> null; every other objects-repository error
// propagates. Mirrors progressStore.mjs's own loadObjectsAggregateOrNull.
async function loadObjectsOrNull(runDir) {
  try {
    return await readObjectsManifest(runDir)
  } catch (error) {
    if (error.code === 'OBJECTS_MISSING') return null
    throw error
  }
}

// I/O: the context every shard's prompt is built from. coverage_execution_manifest.json
// is guaranteed present — testPlanV2Dispatch.mjs only calls this stage once
// runTestPlan's generateCoverageExecutionManifest has already produced it.
async function loadPlanningInputs(runDir) {
  const coverageManifest = await readJson(join(runDir, 'coverage_execution_manifest.json'), null)
  if (!coverageManifest) {
    throw new Error(
      `runProgressPlanningStage: no coverage_execution_manifest.json under ${runDir} — ` +
      'the caller must generate it (generateCoverageExecutionManifest) before dispatching this stage.'
    )
  }
  const qaPlanText = await readFile(join(runDir, 'context', 'qa_plan_input.md'), 'utf8')
  const parsedPlan = parseQaPlan(qaPlanText)
  const envInfo = await readJson(join(runDir, 'context', 'environment.json'), {})
  const objects = await loadObjectsOrNull(runDir)
  return { coverageManifest, parsedPlan, envInfo, objects }
}

// ── Rewrite requests ─────────────────────────────────────────────────────

// Pure: allowedUnitIds sorted in the shard's own canonical unit order (not
// caller-supplied order, not alphabetical) — the brief's exact normalization
// step, required before the requestId hash so two callers describing the
// SAME rewrite in a different array order collide onto the same requestId.
// Exported (Task 14): shardedReviewStage.mjs's own rewrite-request builder
// must produce IDENTICAL requestIds for the identical logical rewrite this
// module later normalizes — reusing this one sort, rather than a second
// implementation that could silently drift from it.
export function sortUnitIdsInShardOrder(unitIds, shardUnitOrder) {
  const position = new Map(shardUnitOrder.map((id, i) => [id, i]))
  return [...unitIds].sort((a, b) => (position.get(a) ?? Infinity) - (position.get(b) ?? Infinity))
}

/**
 * Pure: requestId = SHA-256 over the canonical lean JSON of the five
 * identity fields (requestId itself excluded), with allowedUnitIds already
 * sorted in shard order by the caller. Exported for direct unit testing of
 * the identity formula.
 */
export function computeRewriteRequestId({ shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256 }) {
  return sha256Bytes(canonicalLeanJson({ shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256 }))
}

// Pure: validate + normalize one caller-supplied rewrite spec against the
// current structural read, stamping its requestId. Throws on a request that
// names a shard or unit this progress layout does not own — a structural
// defect in the caller, never a silent no-op.
function normalizeRewriteRequest(raw, structural) {
  const shardDescr = structural.shards.find((s) => s.id === raw.shardId)
  if (!shardDescr) {
    throw new Error(`runProgressPlanningStage: rewriteRequest names unknown shard "${raw.shardId}"`)
  }
  const requested = raw.allowedUnitIds && raw.allowedUnitIds.length > 0 ? raw.allowedUnitIds : shardDescr.unit_ids
  const unknown = requested.filter((id) => !shardDescr.unit_ids.includes(id))
  if (unknown.length > 0) {
    throw new Error(
      `runProgressPlanningStage: rewriteRequest for shard "${raw.shardId}" names unit(s) outside the shard: ${unknown.join(', ')}`
    )
  }
  const allowedUnitIds = sortUnitIdsInShardOrder(requested, shardDescr.unit_ids)
  const feedback = raw.feedback ?? ''
  const reviewRound = raw.reviewRound
  const baseShardSha256 = raw.baseShardSha256
  const requestId = computeRewriteRequestId({ shardId: raw.shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256 })
  // Task 15 post-review fix (Important 2), extended by Task 16 (a third
  // origin, 'user'): `requestedBy` ('gate' | 'review' | 'user') is forwarded
  // opaquely — never part of the requestId hash (the Task 13 contract stays
  // exactly 5 fields) — so unit-commit/rewriteRequestEvents.mjs's
  // origin-scoped round counters see it on the persisted event below.
  return { requestId, shardId: raw.shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256, requestedBy: raw.requestedBy, shardDescr }
}

// I/O: persist every normalized rewrite request as an append-only, idempotent
// `review_rewrite_requested` event carrying the FULL request — independent
// of whether it is currently acceptable (baseShardSha256 may already be
// stale; the request is still recorded for audit/dedup). Shape owned by
// eventsLogger.mjs's appendReviewRewriteRequestedEvent (Task 14) — the SAME
// helper shardedReviewStage.mjs uses when IT decides a rewrite is needed, so
// either caller emitting first for a given requestId is a no-op for the other.
async function persistRewriteRequestEvents(runDir, normalized) {
  for (const r of normalized) {
    await appendReviewRewriteRequestedEvent(runDir, {
      requestId: r.requestId, shardId: r.shardId, allowedUnitIds: r.allowedUnitIds,
      feedback: r.feedback, reviewRound: r.reviewRound, baseShardSha256: r.baseShardSha256,
      requestedBy: r.requestedBy, timestamp: nowIso(),
    })
  }
}

// Pure: a rewrite request is currently ACTIVE (acceptable for dispatch) only
// while its baseShardSha256 still equals the shard's canonical bytes — a
// request whose target shard already moved on (superseded or independently
// promoted) is stale and is skipped, never dispatched.
function activeRewritesByShardId(normalized) {
  return new Map(
    normalized
      .filter((r) => sha256Bytes(r.shardDescr.text) === r.baseShardSha256)
      .map((r) => [r.shardId, r])
  )
}

function wrapWithFeedback(context, feedback) {
  return `## Previous Review Feedback\n\n${feedback}\n\n${context}`
}

// ── Per-shard settle / dispatch ─────────────────────────────────────────────

// I/O: try to promote whatever is CURRENTLY staged for `shardId`, WITHOUT
// ever calling checkoutProgressShard speculatively (that call unconditionally
// overwrites staging with the current canonical bytes — safe only once we
// already know there is nothing worth preserving there). Three outcomes:
//   - no staging file at all -> never dispatched yet (or already cleaned up
//     after a prior promotion) -> { promoted: false }
//   - staging is byte-identical to canonical -> the planner has not written a
//     real edit yet (this dispatch's checkout re-seeded it, untouched since)
//     -> { promoted: false } (promoting a no-op diff would trivially "pass"
//     policy and wrongly mark a still-pristine shard done)
//   - staging differs -> attempt promoteProgressShard; success settles the
//     shard, failure leaves the staged bytes in place for inspection/retry
//     (progressStore.mjs's own contract) and this counts toward the
//     attempt-budget check the caller performs separately.
async function settleStagedShard(runDir, shardId, allowedUnitIds, canonicalText) {
  const stagingPath = shardStagingPath(runDir, shardId)
  if (!existsSync(stagingPath)) return { promoted: false }
  const stagedText = await readFile(stagingPath, 'utf8')
  if (stagedText === canonicalText) return { promoted: false }

  await harvestStagedUsage({
    runDir,
    label: `test-plan-shard-${shardId}`,
    agentName: 'qa-test-planner',
    stagedPath: stagingPath,
  })

  const checkout = { stagingPath, shardId, expectedSha256: sha256Bytes(canonicalText), allowedUnitIds, actor: 'planner' }
  try {
    await promoteProgressShard(runDir, checkout)
    return { promoted: true }
  } catch (err) {
    await debugAppend(runDir, formatProblemEntry(nowIso(),
      `test_plan shard "${shardId}" staged output rejected: ${err.message}`,
      'Re-dispatching this shard for another planner attempt.'))
    return { promoted: false, error: err }
  }
}

// Pure: shards never yet successfully promoted — current canonical text is
// still byte-identical to a freshly-rendered scaffold.
function basePendingShardIds(structural, freshTextByShardId) {
  return structural.shards
    .filter((s) => s.text === freshTextByShardId.get(s.id))
    .map((s) => s.id)
}

function attemptCountFor(events, shardId, rewrite) {
  return rewrite
    ? events.filter((e) => e.kind === 'planner_rewrite_dispatched' && e.request_id === rewrite.requestId).length
    : events.filter((e) => e.kind === 'spawn' && e.stage === 'test_plan' && e.unit_id === shardId).length
}

// I/O: check out + build the dispatch entry for one still-pending shard.
// Safe to call now — the caller has already confirmed (via settleStagedShard)
// there is nothing in staging worth preserving.
async function buildShardDispatch({ runDir, shardId, shardDescr, rewrite, attempt, coverageManifest, parsedPlan, objects, envInfo }) {
  const allowedUnitIds = rewrite ? rewrite.allowedUnitIds : shardDescr.unit_ids
  const checkout = await checkoutProgressShard(runDir, shardId, { actor: 'planner', allowedUnitIds })
  const context = buildShardContext({
    shard: { id: shardDescr.id, family: shardDescr.family, unit_ids: allowedUnitIds },
    manifest: coverageManifest, parsedPlan, objects, envInfo,
  })
  const promptText = rewrite ? wrapWithFeedback(context, rewrite.feedback) : context
  const label = rewrite ? `test-plan-rewrite-${rewrite.requestId.slice(0, 12)}` : `test-plan-shard-${shardId}`

  return {
    request: {
      ...buildDispatchRequest({
        agentName: 'qa-test-planner',
        args: { label, task: promptText, output_file: checkout.stagingPath, output_format: 'markdown' },
      }),
      shard_id: shardId,
      ...(rewrite ? { rewrite_request_id: rewrite.requestId } : {}),
    },
    shardId, rewrite, attempt,
  }
}

async function appendDispatchEvent(runDir, dispatch, manifestPath) {
  if (dispatch.rewrite) {
    await appendEvent(runDir, {
      kind: 'planner_rewrite_dispatched', stage: 'test_plan', attempt: dispatch.attempt, id: dispatch.rewrite.requestId,
      request_id: dispatch.rewrite.requestId, shard_id: dispatch.shardId, manifest_path: manifestPath, timestamp: nowIso(),
    })
    return
  }
  await appendSpawnEvent(runDir, {
    stage: 'test_plan', attempt: dispatch.attempt, subagent: 'qa-test-planner', unit_id: dispatch.shardId,
    manifest_path: manifestPath, timestamp: nowIso(),
  })
}

/**
 * I/O: the coverage-contract v2 test_plan stage — one independent request per
 * pending shard, each editing its own preseeded staging checkout. Ensures the
 * canonical progress store exists (initializeProgressStore, sourcing the REAL
 * objects aggregate through the same loader validateCanonicalProgress uses —
 * closing the Task 11 hand-off gap), settles any staged output already
 * produced by a prior wave, and either completes the stage (every canonical
 * shard valid) or throws a combined `SpawnSignal` wave manifest for whatever
 * remains pending. `rewriteRequests` (caller-supplied; this stage never reads
 * them off disk) layer additional per-shard/per-unit revision dispatches on
 * top of the base wave — see computeRewriteRequestId's doc comment for the
 * identity contract.
 *
 * @param {{ taskPath: string, runPath: string, task: object, run: object }} state
 * @param {{ runDir: string }} opts
 * @param {{ rewriteRequests?: Array<{ shardId: string, allowedUnitIds?: string[], feedback: string, reviewRound: number, baseShardSha256: string, requestedBy?: 'gate'|'review'|'user' }> }} [extra]
 */
export async function runProgressPlanningStage(state, opts, { rewriteRequests = [] } = {}) {
  const { task, run } = state
  const runDir = opts.runDir

  const structural = await initializeProgressStore(runDir, {})
  const { coverageManifest, parsedPlan, envInfo, objects } = await loadPlanningInputs(runDir)

  const freshPartition = partitionProgressUnits(coverageManifest, renderUnitScaffold, structural.manifest.policy || DEFAULT_PROGRESS_POLICY)
  const freshTextByShardId = new Map(freshPartition.shards.map((s) => [s.id, s.text]))

  const events = await readEvents(runDir)

  const normalizedRewrites = rewriteRequests.map((r) => normalizeRewriteRequest(r, structural))
  await persistRewriteRequestEvents(runDir, normalizedRewrites)
  const activeRewrites = activeRewritesByShardId(normalizedRewrites)

  const candidateShardIds = [...new Set([...basePendingShardIds(structural, freshTextByShardId), ...activeRewrites.keys()])]

  const stillPendingIds = []
  for (const shardId of candidateShardIds) {
    const shardDescr = structural.shards.find((s) => s.id === shardId)
    const rewrite = activeRewrites.get(shardId) || null
    const allowedUnitIds = rewrite ? rewrite.allowedUnitIds : shardDescr.unit_ids
    const settled = await settleStagedShard(runDir, shardId, allowedUnitIds, shardDescr.text)
    if (!settled.promoted) stillPendingIds.push(shardId)
  }

  if (stillPendingIds.length === 0) {
    await validateCanonicalProgress(runDir)
    const { task: t, run: r } = await finishStageWithEvent(task, run, 'test_plan', { runDir })
    return { ...state, task: t, run: r }
  }

  const dispatches = []
  for (const shardId of stillPendingIds) {
    const shardDescr = structural.shards.find((s) => s.id === shardId)
    const rewrite = activeRewrites.get(shardId) || null
    const attemptCount = attemptCountFor(events, shardId, rewrite)

    if (attemptCount >= MAX_PLANNER_ATTEMPTS) {
      const scope = rewrite ? `rewrite request "${rewrite.requestId}" for shard "${shardId}"` : `shard "${shardId}"`
      const msg = `test_plan planning wave: ${scope} failed after ${attemptCount} planner attempts. ` +
        `Missing/invalid staged output at ${shardStagingPath(runDir, shardId)}`
      await debugAppend(runDir, formatProblemEntry(nowIso(), msg, 'Exhausted the planner attempt budget for this shard.'))
      throw new Error(msg)
    }

    dispatches.push(await buildShardDispatch({
      runDir, shardId, shardDescr, rewrite, attempt: attemptCount + 1, coverageManifest, parsedPlan, objects, envInfo,
    }))
  }

  const manifest = { requests: dispatches.map((d) => d.request) }
  const manifestPath = join(runDir, 'spawn_manifest_test_plan.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'test_plan', { runDir })
  for (const dispatch of dispatches) {
    await appendDispatchEvent(runDir, dispatch, manifestPath)
  }
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
