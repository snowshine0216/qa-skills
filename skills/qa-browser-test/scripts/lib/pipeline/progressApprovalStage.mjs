// I/O boundary: the user_plan_approval stage's dispatch/resume/binding state
// machine (Task 16, Increment 3 — "Bind whole-plan user approval to an
// immutable snapshot"). Extracted out of runStage.mjs's runUserPlanApproval
// (Task 5 introduced the digest itself via buildApprovalManifestBase +
// materializeProgressSnapshot; this module owns the STAGE's state machine,
// mirroring the progressPlanningStage.mjs / shardedReviewStage.mjs split
// already established for test_plan/review).
//
// Module size: over the <200-line ideal (CLAUDE.md), consistent with this
// codebase's other stage modules (shardedReviewStage.mjs ~400,
// progressPlanningStage.mjs ~350) — a single stage owns three genuinely
// separate concerns (v1 compatibility, v2 digest-binding preconditions, v2
// feedback routing/scope protocol) that share no state and were kept as one
// file only because they are all reached through the ONE exported entry
// point, runProgressApprovalStage, exactly as the sibling stage modules do.
//
// V1 (legacy monolithic test_progress.md) semantics are preserved byte-for-
// byte — runLegacyApproval below is a straight extraction of the pre-Task-16
// runUserPlanApproval body, plus the one addition every approval (v1 and v2
// alike) now gets: `task.user_plan_approved_snapshot_sha256`, binding a
// successful approval to the digest it approved (see completeApproval).
//
// V2 (canonical/sharded progress) adds:
//   - a defensive precondition (assertApprovalPreconditions): the approval
//     request may only be dispatched once test_plan AND review are both
//     'completed' — i.e. the coverage gate, every shard review, and the
//     header review have already passed (dispatchShardedReview only marks
//     'review' completed on a genuine `status: 'passed'`). This is provably
//     true by pipeline ordering (run.sh always calls test_plan/review before
//     user_plan_approval) but is re-checked here so a caller-contract bug
//     upstream fails loud instead of silently issuing an approval request
//     for an unreviewed plan.
//   - feedback routing: `user_approval_result.json`'s feedback branch may now
//     carry `affected_unit_ids` — a non-empty, manifest-known list routes
//     DIRECTLY to the owning shard(s) as a scoped rewrite request (mirrors
//     coverage-contract/gateRouter.mjs's per-shard grouping), persisted the
//     SAME way a gate/review rewrite is (`review_rewrite_requested`,
//     rewriteRequestEvents.mjs's shared helpers) but tagged with a THIRD
//     origin marker, `requested_by: 'user'` (see the note below).
//   - unscoped feedback (no affected_unit_ids) NEVER guesses a shard — it
//     pauses with `spawn_manifest_user_feedback_scope.json` and waits for
//     `user_feedback_scope_result.json` to say `scope: 'units'` (route to
//     shards, same as above) or `scope: 'header_source'` (a non-waivable
//     STOP — no shard rewrite can fix header/source content).
//   - stale-digest rejection: a `user_feedback_scope_result.json` whose
//     request_id/snapshot_sha256 no longer match the current dispatch is
//     classified USER_FEEDBACK_SCOPE_STALE, PRESERVED on disk (never
//     unlinked), and a fresh manifest is reissued against the current
//     snapshot — see classifyFeedbackScopeResult.
//
// Post-review fixes (three findings, each with its own evidence in
// task-16-report.md):
//   - Critical 1: `user_approval_result.json`'s `approved: true` is no
//     longer trusted blindly — consumeApprovalResult compares the digest the
//     approval was actually dispatched at (read back from
//     `spawn_manifest_user_approval.json`, or an OPTIONAL `snapshot_sha256`
//     on the result itself when present) against the CURRENT assembled
//     digest. A late-arriving approval answering a since-superseded dispatch
//     (a replan completed underneath it) is preserved, recorded as a durable
//     `user_approval_result_stale` event, and a fresh manifest is reissued —
//     completeApproval is only ever reached once the digests match, so an
//     approval can never be audit-bound to a digest the approver did not see.
//   - Important 2: a `header_source` block (see blockOnHeaderSourceFeedback)
//     now records the `snapshot_sha256` it applies to, and
//     assertNoActiveHeaderSourceBlock re-checks it on EVERY v2 entry — the
//     block re-throws for as long as the digest has not moved, and is only
//     ever cleared once it has (proving header/source inputs actually
//     changed and a fresh cycle succeeded).
//   - Important 3: consumeFeedbackScopeResult now validates a
//     `user_feedback_scope_result.json`'s SEMANTICS (unknown scope value,
//     empty/unknown affected_unit_ids) — see validateScopeResultSemantics —
//     BEFORE ever unlinking either round-trip file, so an invalid-but-fresh
//     result can be corrected and resubmitted instead of being destroyed.
//
// Origin-marker decision ('user' round budget): unit-commit/rewriteRequestEvents.mjs's
// countRewriteRoundsFor/findActiveRewriteEvent are already origin-scoped —
// adding a third origin string here does not affect 'gate' or 'review'
// counting at all. Unlike 'gate' (MAX_GATE_ROUNDS_PER_SHARD) and 'review'
// (MAX_REVIEW_ROUNDS_PER_SHARD), 'user'-origin rounds are NOT capped: a
// gate/review round exists to bound a fully-automated retry loop against an
// unfixable defect, but a 'user' round only ever advances when a human
// operator explicitly submits a NEW user_approval_result.json / scope
// result — there is no automated resubmission to run away, so each
// submission already IS "a fresh operator-granted batch" (plan-shared-context
// language for the review-round reset condition). `reviewRound` is still
// tracked (countRewriteRoundsFor) purely for computeRewriteRequestId identity
// and audit trail, never compared against a cap. See task-16-report.md for
// the full analysis.

import { writeFile, unlink, rename } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { beginStageWithEvent, finishStageWithEvent, resetStage, saveState } from '../run-context/workflowState.mjs'
import { debugAppend, formatDebugEntry, formatProblemEntry } from '../run-context/debugLog.mjs'
import { appendEvent, appendSpawnEvent, appendReviewRewriteRequestedEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { readProgress, materializeProgressSnapshot } from '../progress-tracking/progressRepository.mjs'
import { assertCheckpointReviewBindings, captureCheckpointReviewBindings } from '../progress-tracking/checkpointApproval.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { computeRewriteRequestId, sortUnitIdsInShardOrder } from './progressPlanningStage.mjs'
import { countRewriteRoundsFor, findActiveRewriteEvent, rewriteRequestFromEvent } from '../unit-commit/rewriteRequestEvents.mjs'

// This module's origin tag for every `review_rewrite_requested` event it
// persists — see unit-commit/rewriteRequestEvents.mjs and the origin-marker
// note above. Never confused with 'gate' (coverage-contract/gateRouter.mjs)
// or 'review' (review/shardedReviewStage.mjs) — each is independently
// counted by the shared origin-scoped helpers.
const USER_FEEDBACK_ORIGIN = 'user'

// I/O: unlink an operator control file (approval/block/manifest/result round-
// trip artifacts), tolerating only the benign case — the file is already
// gone (ENOENT), e.g. a re-entry that already consumed it. Any other failure
// (EACCES, EBUSY, EPERM, EISDIR, ...) propagates instead of being swallowed —
// mirrors reviewExhaustionHandlers.mjs's handleReviewExhausted cleanup (search "P1 #374"),
// this module's own established fix for the identical blanket-catch bug.
// A silently-swallowed non-ENOENT failure here would leave the control file
// on disk to be re-consumed on the next resume with nothing reported
// anywhere. Exported so the propagation behavior can be unit-tested directly
// (progressApprovalStage.test.mjs) — every downstream step reachable AFTER
// any of this module's six call sites (completeApproval, routeUserFeedbackToShards,
// dispatchFeedbackScopeManifest, ...) itself needs to create fresh files
// under runDir (not least unit-commit/commitLock.mjs's exclusive `.commit.lock`),
// so an end-to-end fixture cannot isolate "the unlink itself failed" from "some
// later write also failed" — the helper is the one seam precise enough to prove.
export async function unlinkIfExists(path) {
  await unlink(path).catch((error) => {
    if (error.code !== 'ENOENT') throw error
  })
}

export const USER_FEEDBACK_SCOPE_STALE = 'USER_FEEDBACK_SCOPE_STALE'
export const USER_FEEDBACK_HEADER_SOURCE_REQUIRED = 'USER_FEEDBACK_HEADER_SOURCE_REQUIRED'

function spawnSignal(manifestPath) {
  return Object.assign(new Error('spawn'), { type: 'SpawnSignal', manifestPath })
}

// ── Manifest content (shared by v1 and v2) ──────────────────────────────────

// Pure: the audit_summary block embedded in user_plan_approval spawn manifests
// when a Stage-2 seed was used — how many seed entries survived unmodified,
// which planner fields got filled in on kept entries, and which entries the
// audit-and-enrich pass added on its own. Returns null when no seed was used.
export function buildUserApprovalAuditSummary(seed, final) {
  if (!seed) return null
  const PLANNER_FIELDS_SUMMARY = ['scenarios', 'target_location', 'creation_profile', 'when_to_use']
  const findOriginal = (name) =>
    (seed.strategy_objects || []).find(e => e.name === name)
      || (seed.standalone_files || []).find(e => e.name === name)
  const all = [...(final.strategy_objects || []), ...(final.standalone_files || [])]
  const seedKept = all.filter(e => e.source === 'seed').length
  const auditInferred = all.filter(e => e.source === 'audit_inferred')

  const fills = { scenarios: 0, target_location: 0, creation_profile: 0, when_to_use: 0 }
  for (const e of all.filter(x => x.source === 'seed')) {
    const orig = findOriginal(e.name)
    if (!orig) continue
    for (const f of PLANNER_FIELDS_SUMMARY) {
      const hadBefore = orig[f] !== undefined && orig[f] !== null
        && !(Array.isArray(orig[f]) && orig[f].length === 0)
      const hasAfter = e[f] !== undefined && e[f] !== null
        && !(Array.isArray(e[f]) && e[f].length === 0)
      if (!hadBefore && hasAfter) fills[f] += 1
    }
  }

  return {
    seed_kept: seedKept,
    seed_enriched_fields: fills,
    audit_inferred_added: auditInferred.length,
    audit_inferred_names: auditInferred.map(e => e.name),
  }
}

// I/O: fold an audit_summary onto a manifest when Stage 1 locked a seed —
// a no-op passthrough otherwise.
async function enrichApprovalManifest(manifest, runDir) {
  const seedPath = join(runDir, 'objects_to_create.seed.normalized.json')
  if (!existsSync(seedPath)) return manifest
  const seed = await readJson(seedPath, null)
  const finalObj = await readObjectsManifest(runDir)
  if (!finalObj) return manifest
  const summary = buildUserApprovalAuditSummary(seed, finalObj)
  return { ...manifest, audit_summary: summary }
}

// I/O: the user_plan_approval spawn manifest's base shape — a fresh
// operator/agent needs ONE complete, stable view of the test plan to approve
// or reject, so this materializes an immutable content-addressed progress
// snapshot immediately before the manifest is written and references THAT
// (never the mutable root test_progress.md — see plan-shared-context.md's
// snapshot policy). Works uniformly for v1 and v2 — readProgress/
// materializeProgressSnapshot already branch on format internally, so both
// shapes always publish an immutable repository snapshot; neither ever
// publishes a mutable legacy root path. `test_plan_path` is kept (pointing at
// the snapshot) for SKILL.md's documented "Read test_progress.md at
// manifest.test_plan_path" instruction; `snapshot_path`/`snapshot_sha256` are
// the canonical Task 5 fields.
async function buildApprovalManifestBase(runDir, { type, iteration }) {
  const snapshot = await materializeProgressSnapshot(runDir)
  return {
    type,
    test_plan_path: snapshot.path,
    snapshot_path: snapshot.path,
    snapshot_sha256: snapshot.sha256,
    ...(snapshot.checkpoint_presentation ? { checkpoint_presentation: snapshot.checkpoint_presentation } : {}),
    iteration,
  }
}

// I/O: write + (optionally) begin-stage + dispatch the base approval manifest
// (`type: 'user_plan_approval'`) — used both for the very first dispatch
// (`begin: true`) and for a plain re-emit on resume when neither a result nor
// an outstanding scope round-trip exists yet (`begin: false`). Shared by v1
// and v2 (routeUserFeedbackToShards's `type: 'user_plan_revision'` sibling
// stays separate since it needs its own iteration/reset bookkeeping).
async function dispatchApprovalManifest(state, opts, { begin }) {
  const { task, run } = state
  const runDir = opts.runDir
  const iteration = task.user_plan_approval_iteration ?? 0
  const manifestPath = join(runDir, 'spawn_manifest_user_approval.json')
  const base = await buildApprovalManifestBase(runDir, { type: 'user_plan_approval', iteration })
  await writeJson(manifestPath, await enrichApprovalManifest(base, runDir))

  if (begin) {
    const { task: t2, run: r2 } = await beginStageWithEvent(task, run, 'user_plan_approval', { runDir })
    await appendSpawnEvent(runDir, { stage: 'user_plan_approval', subagent: 'orchestrator', attempt: 1, manifest_path: manifestPath, timestamp: nowIso() })
    await saveState({ ...state, task: t2, run: r2 })
  }
  throw spawnSignal(manifestPath)
}

// Complete approval bound to the immutable Markdown and optional presentation snapshots.
async function completeApproval(state, opts) {
  const { task, run } = state
  const runDir = opts.runDir
  const progress = await readProgress(runDir)
  await captureCheckpointReviewBindings(runDir, progress)
  const snapshot = await materializeProgressSnapshot(runDir)
  if (snapshot.sha256 !== sha256Bytes(progress.assembledText)) throw Object.assign(new Error('CHECKPOINT_GENERATION_STALE'), { code: 'CHECKPOINT_GENERATION_STALE' })
  const approvedTask = { ...task, user_plan_approved_snapshot_sha256: snapshot.sha256,
    ...(snapshot.checkpoint_presentation ? { user_plan_approved_checkpoint_presentation_sha256: snapshot.checkpoint_presentation.sha256 } : {}) }
  const { task: completedTask, run: completedRun } = await finishStageWithEvent(approvedTask, run, 'user_plan_approval', { runDir })
  await debugAppend(runDir, formatDebugEntry(nowIso(), 'user_plan_approval:approved', {
    iteration: task.user_plan_approval_iteration ?? 0, snapshot_sha256: snapshot.sha256,
  }))
  return { ...state, task: completedTask, run: completedRun }
}

// ── V1 (legacy) — unchanged behavior, extracted verbatim ───────────────────

async function runLegacyApproval(state, opts) {
  const { task, run } = state
  const approvalPath = join(opts.runDir, 'user_approval_result.json')

  if (task.stages.user_plan_approval.status === 'in_progress') {
    const result = await readJson(approvalPath, null)

    if (result) {
      await unlinkIfExists(approvalPath)

      if (result.approved) {
        return await completeApproval(state, opts)
      }

      const iteration = (task.user_plan_approval_iteration ?? 0) + 1
      const feedback = result.feedback || ''
      await writeFile(join(opts.runDir, `user_feedback_iteration_${iteration}.md`), feedback, 'utf8')
      // review_feedback.md is read by buildRewritePrompt in testPlanV1Dispatch.mjs.
      await writeFile(join(opts.runDir, 'review_feedback.md'), feedback, 'utf8')

      await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'user_plan_approval:feedback', {
        iteration, feedbackLength: feedback.length,
      }))

      let resetTask = resetStage(task, 'test_plan')
      resetTask = resetStage(resetTask, 'review')
      resetTask = { ...resetTask, user_plan_approval_iteration: iteration }

      const manifest = await buildApprovalManifestBase(opts.runDir, { type: 'user_plan_revision', iteration })
      const manifestPath = join(opts.runDir, 'spawn_manifest_user_approval.json')
      await writeJson(manifestPath, await enrichApprovalManifest(manifest, opts.runDir))
      await appendSpawnEvent(opts.runDir, { stage: 'user_plan_approval', subagent: 'orchestrator', attempt: iteration, manifest_path: manifestPath, timestamp: nowIso() })
      await saveState({ ...state, task: resetTask, run })
      throw spawnSignal(manifestPath)
    }

    const manifestPath = join(opts.runDir, 'spawn_manifest_user_approval.json')
    const manifest = await buildApprovalManifestBase(opts.runDir, {
      type: 'user_plan_approval', iteration: task.user_plan_approval_iteration ?? 0,
    })
    await writeJson(manifestPath, await enrichApprovalManifest(manifest, opts.runDir))
    throw spawnSignal(manifestPath)
  }

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'user_plan_approval', { runDir: opts.runDir })
  const manifest = await buildApprovalManifestBase(opts.runDir, { type: 'user_plan_approval', iteration: 0 })
  const manifestPath = join(opts.runDir, 'spawn_manifest_user_approval.json')
  await writeJson(manifestPath, await enrichApprovalManifest(manifest, opts.runDir))
  await appendSpawnEvent(opts.runDir, { stage: 'user_plan_approval', subagent: 'orchestrator', attempt: 1, manifest_path: manifestPath, timestamp: nowIso() })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}

// ── V2 — precondition + unit-ID feedback routing ────────────────────────────

function assertApprovalPreconditions(task) {
  if (task.stages.test_plan?.status !== 'completed' || task.stages.review?.status !== 'completed') {
    throw new Error(
      'runProgressApprovalStage: user_plan_approval requires test_plan and review to already be ' +
      'completed (the coverage gate, every shard review, and the header review must all pass) ' +
      'before an approval request can be issued.'
    )
  }
}

async function assertV2ApprovalReady(task, runDir, progress) {
  assertApprovalPreconditions(task)
  await assertNoActiveHeaderSourceBlock(runDir)
  await assertCheckpointReviewBindings(runDir, progress)
}

// Pure: bucket `unitIds` by the shard that owns each one (progress.shards,
// the SAME `{ id, unit_ids, text }` shape gateRouter.mjs/shardedReviewStage.mjs
// use). Any id this progress layout does not recognize is collected in
// `unknown` rather than silently dropped — the caller throws rather than
// guessing which shard an unrecognized id might belong to.
function groupUnitIdsByShard(unitIds, shards) {
  const byShardId = new Map()
  const unknown = []
  for (const unitId of unitIds) {
    const shard = shards.find((s) => (s.unit_ids || []).includes(unitId))
    if (!shard) { unknown.push(unitId); continue }
    byShardId.set(shard.id, [...(byShardId.get(shard.id) || []), unitId])
  }
  return { byShardId, unknown }
}

// Pure: turn a shard->unitIds grouping into Task-13-shaped rewriteRequests,
// tagged `requestedBy: 'user'`. Reuses an already-active request for the
// shard's CURRENT digest instead of minting a duplicate (mirrors
// gateRouter.buildShardRewriteRequests) — but, per the origin-marker
// decision above, never checks a round cap for this origin.
function buildUserRewriteRequests(byShardId, shards, feedback, events) {
  const requests = []
  for (const [shardId, unitIds] of byShardId) {
    const shard = shards.find((s) => s.id === shardId)
    const baseShardSha256 = sha256Bytes(shard.text)
    const active = findActiveRewriteEvent(events, shardId, baseShardSha256, USER_FEEDBACK_ORIGIN)
    if (active) {
      requests.push({ ...rewriteRequestFromEvent(active), isNew: false })
      continue
    }
    const allowedUnitIds = sortUnitIdsInShardOrder(unitIds, shard.unit_ids)
    const reviewRound = countRewriteRoundsFor(events, shardId, USER_FEEDBACK_ORIGIN) + 1
    const requestId = computeRewriteRequestId({ shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256 })
    requests.push({ requestId, shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256, requestedBy: USER_FEEDBACK_ORIGIN, isNew: true })
  }
  return requests
}

// I/O: route feedback that already names its affected unit(s) — either given
// directly on user_approval_result.json, or resolved via a scope:'units'
// round-trip — straight to the owning shard(s). Persists a scoped rewrite
// request per shard (never a whole-document reset), resets test_plan+review
// so the wave machine re-plans/re-reviews ONLY the affected shard(s), bumps
// the approval iteration, and dispatches a `user_plan_revision` manifest —
// the SAME shape/semantics the v1 whole-document feedback branch already
// uses ("call --resume immediately").
async function routeUserFeedbackToShards(state, opts, progress, unitIds, feedback) {
  const { task, run } = state
  const runDir = opts.runDir

  const { byShardId, unknown } = groupUnitIdsByShard(unitIds, progress.shards)
  if (unknown.length > 0) {
    throw new Error(`runProgressApprovalStage: user feedback names unit(s) not present in the current progress manifest: ${unknown.join(', ')}`)
  }

  const events = await readEvents(runDir)
  const requests = buildUserRewriteRequests(byShardId, progress.shards, feedback, events)
  for (const r of requests) {
    if (!r.isNew) continue
    await appendReviewRewriteRequestedEvent(runDir, {
      requestId: r.requestId, shardId: r.shardId, allowedUnitIds: r.allowedUnitIds,
      feedback: r.feedback, reviewRound: r.reviewRound, baseShardSha256: r.baseShardSha256,
      requestedBy: r.requestedBy, timestamp: nowIso(),
    })
  }

  const iteration = (task.user_plan_approval_iteration ?? 0) + 1
  await writeFile(join(runDir, `user_feedback_iteration_${iteration}.md`), feedback, 'utf8')

  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  resetTask = { ...resetTask, user_plan_approval_iteration: iteration }

  const manifestPath = join(runDir, 'spawn_manifest_user_approval.json')
  const base = await buildApprovalManifestBase(runDir, { type: 'user_plan_revision', iteration })
  await writeJson(manifestPath, await enrichApprovalManifest(base, runDir))
  await appendSpawnEvent(runDir, { stage: 'user_plan_approval', subagent: 'orchestrator', attempt: iteration, manifest_path: manifestPath, timestamp: nowIso() })

  await debugAppend(runDir, formatDebugEntry(nowIso(), 'user_plan_approval:feedback_routed', {
    iteration, shardIds: [...byShardId.keys()], unitIds,
  }))

  await saveState({ ...state, task: resetTask, run })
  throw spawnSignal(manifestPath)
}

// ── V2 — unscoped feedback / scope round-trip ───────────────────────────────

function feedbackScopeManifestPath(runDir) {
  return join(runDir, 'spawn_manifest_user_feedback_scope.json')
}
function feedbackScopeResultPath(runDir) {
  return join(runDir, 'user_feedback_scope_result.json')
}

/**
 * Pure: request_id = sha256(canonicalLeanJson({ snapshot_sha256, feedback })) —
 * exported for direct testing of the identity formula (mirrors
 * progressPlanningStage.computeRewriteRequestId's own exported pattern).
 */
export function computeFeedbackScopeRequestId({ snapshotSha256, feedback }) {
  return sha256Bytes(canonicalLeanJson({ snapshot_sha256: snapshotSha256, feedback }))
}

// I/O: write (or re-write, idempotently) the feedback-scope manifest and
// pause. `recordDispatch` is true only for the FIRST dispatch of a given
// unscoped-feedback cycle — a plain re-emit (no result yet) or a stale
// reissue never appends a second spawn event for the same cycle.
async function dispatchFeedbackScopeManifest(state, opts, feedback, { recordDispatch }) {
  const { task } = state
  const runDir = opts.runDir
  const snapshot = await materializeProgressSnapshot(runDir)
  const requestId = computeFeedbackScopeRequestId({ snapshotSha256: snapshot.sha256, feedback })
  const manifest = { type: 'user_feedback_scope', request_id: requestId, snapshot_sha256: snapshot.sha256, feedback }
  const manifestPath = feedbackScopeManifestPath(runDir)
  await writeJson(manifestPath, manifest)
  if (recordDispatch) {
    await appendSpawnEvent(runDir, {
      stage: 'user_plan_approval', subagent: 'orchestrator', unit_id: 'feedback_scope',
      attempt: (task.user_plan_approval_iteration ?? 0) + 1,
      manifest_path: manifestPath, timestamp: nowIso(),
    })
  }
  throw spawnSignal(manifestPath)
}

/**
 * Pure: classify a submitted `user_feedback_scope_result.json` against the
 * manifest that was actually dispatched and the CURRENT snapshot digest.
 * Exported for direct unit testing without I/O.
 */
export function classifyFeedbackScopeResult({ dispatchedManifest, scopeResult, currentSnapshotSha256 }) {
  if (!dispatchedManifest) return { code: USER_FEEDBACK_SCOPE_STALE, reason: 'missing_manifest' }
  if (scopeResult.request_id !== dispatchedManifest.request_id) return { code: USER_FEEDBACK_SCOPE_STALE, reason: 'request_id_mismatch' }
  if (scopeResult.snapshot_sha256 !== currentSnapshotSha256) return { code: USER_FEEDBACK_SCOPE_STALE, reason: 'snapshot_mismatch' }
  return { code: null }
}

const HEADER_SOURCE_BLOCK_FILENAME = 'user_feedback_header_source_block.json'

function headerSourceBlockPath(runDir) {
  return join(runDir, HEADER_SOURCE_BLOCK_FILENAME)
}

// I/O: a non-waivable STOP — the feedback concerns header/source content, not
// a specific unit, so no shard rewrite can ever fix it. Mirrors
// shardedGateRouting.mjs's stopOnUnroutableGateViolation / dispatchShardedReview's
// review_block.json shape: write an audit record (Important 2 fix: now
// carrying `snapshot_sha256` — the digest this block applies to), then throw
// a typed, non-retried error. Resume only after the operator edits
// header/source inputs and a fresh digest+gate+review+approval cycle
// succeeds — enforced by assertNoActiveHeaderSourceBlock below, which
// re-throws on every v2 entry as long as the digest has not moved.
async function blockOnHeaderSourceFeedback(runDir, feedback, snapshotSha256) {
  await writeJson(headerSourceBlockPath(runDir), {
    classification: 'header_source', feedback: feedback ?? null, snapshot_sha256: snapshotSha256, timestamp: nowIso(),
  })
  await debugAppend(runDir, formatProblemEntry(nowIso(),
    'user feedback scoped to header/source content — cannot be routed to any shard rewrite',
    'Non-waivable. Update the header/source inputs and start a fresh digest+gate+review+approval cycle before resuming.',
  ))
  const err = new Error(
    `${USER_FEEDBACK_HEADER_SOURCE_REQUIRED}: user feedback concerns header/source content, not a specific ` +
    `unit — update the header/source inputs and start a fresh gate+review+approval cycle. See ${HEADER_SOURCE_BLOCK_FILENAME}.`
  )
  err.code = USER_FEEDBACK_HEADER_SOURCE_REQUIRED
  throw err
}

// I/O (Important 2 fix): re-derive the CURRENT assembled digest and compare
// against a stored header_source block, on EVERY v2 entry — not just the
// moment the block was first written. A block with no on-disk file is a
// no-op (never blocked, or already cleared). A block whose digest still
// matches current means header/source inputs have NOT changed since the
// block — re-throw the SAME non-waivable stop (this is what closes the gap
// runV2Approval previously had: both scope files were already unlinked by
// the time the block was written, so nothing on the "in_progress, no result
// yet" resume path used to know a block was still active, and a fresh
// approved:true would sail through at the identical digest). A digest that
// HAS changed means the plan-shared-context.md contract's own precondition
// (assertApprovalPreconditions, checked immediately before this call) has
// already proven test_plan+review completed again for the new content — the
// stale block is cleared so the normal approval flow proceeds.
async function assertNoActiveHeaderSourceBlock(runDir) {
  const blockPath = headerSourceBlockPath(runDir)
  const block = await readJson(blockPath, null)
  if (!block) return
  const currentSnapshot = await materializeProgressSnapshot(runDir)
  if (block.snapshot_sha256 === currentSnapshot.sha256) {
    const err = new Error(
      `${USER_FEEDBACK_HEADER_SOURCE_REQUIRED}: user feedback concerns header/source content and the plan has not ` +
      `changed since it was blocked — update the header/source inputs and start a fresh gate+review+approval cycle. ` +
      `See ${HEADER_SOURCE_BLOCK_FILENAME}.`
    )
    err.code = USER_FEEDBACK_HEADER_SOURCE_REQUIRED
    throw err
  }
  // Digest changed — header/source inputs were updated and a fresh cycle
  // already succeeded. Clear the now-stale block.
  await unlinkIfExists(blockPath)
}

// Pure (Important 3 fix): validate a `user_feedback_scope_result.json`'s
// SEMANTICS — independent of digest staleness, which classifyFeedbackScopeResult
// already covers — before the caller ever unlinks the round-trip files. An
// invalid-but-otherwise-fresh result (unknown scope value, empty/unknown
// affected_unit_ids for scope:'units', a non-empty list for scope:
// 'header_source') must never destroy the pending question — the operator
// needs the SAME manifest/result pair still on disk to correct and resubmit.
// Returns an error message string, or null when valid.
function validateScopeResultSemantics(scopeResult, progress) {
  if (scopeResult.scope === 'header_source') {
    if ((scopeResult.affected_unit_ids || []).length !== 0) {
      return 'runProgressApprovalStage: user_feedback_scope_result.json scope "header_source" requires an empty affected_unit_ids list'
    }
    return null
  }
  if (scopeResult.scope === 'units') {
    const unitIds = scopeResult.affected_unit_ids || []
    if (unitIds.length === 0) {
      return 'runProgressApprovalStage: user_feedback_scope_result.json scope "units" requires a non-empty affected_unit_ids list'
    }
    const { unknown } = groupUnitIdsByShard(unitIds, progress.shards)
    if (unknown.length > 0) {
      return `runProgressApprovalStage: user_feedback_scope_result.json names unit(s) not present in the current progress manifest: ${unknown.join(', ')}`
    }
    return null
  }
  return `runProgressApprovalStage: user_feedback_scope_result.json has unknown scope "${scopeResult.scope}"`
}

// I/O: consume `user_feedback_scope_result.json` — reject a stale
// request_id/snapshot_sha256 (preserving the stale file and reissuing
// against the current snapshot, never routing it), otherwise validate scope
// SEMANTICS before ever consuming the round-trip (Important 3 — an invalid
// result must survive so the operator can correct and resubmit), then
// dispatch to scope: 'units' (route to owner shards) or 'header_source'
// (non-waivable STOP).
async function consumeFeedbackScopeResult(state, opts, progress, scopeResult) {
  const runDir = opts.runDir
  const manifestPath = feedbackScopeManifestPath(runDir)
  const dispatchedManifest = await readJson(manifestPath, null)
  const currentSnapshot = await materializeProgressSnapshot(runDir)

  const classification = classifyFeedbackScopeResult({
    dispatchedManifest, scopeResult, currentSnapshotSha256: currentSnapshot.sha256,
  })

  if (classification.code === USER_FEEDBACK_SCOPE_STALE) {
    await appendEvent(runDir, {
      kind: 'user_feedback_scope_stale', stage: 'user_plan_approval', attempt: 1,
      id: `${scopeResult.request_id ?? 'none'}::${classification.reason}`,
      request_id: scopeResult.request_id ?? null, snapshot_sha256: scopeResult.snapshot_sha256 ?? null,
      reason: classification.reason, timestamp: nowIso(),
    })
    await debugAppend(runDir, formatProblemEntry(nowIso(),
      `user_feedback_scope_result.json is stale (${classification.reason}) — preserving it and reissuing against the current snapshot`,
      `submitted request_id=${scopeResult.request_id ?? '(none)'} snapshot_sha256=${scopeResult.snapshot_sha256 ?? '(none)'}`,
    ))
    // Preserve the stale result on disk — never unlinked here.
    if (classification.reason === 'missing_manifest') {
      // MINOR (a): no trustworthy record of what feedback text was being
      // scoped — never source it from the untrusted submitted result. Fall
      // back to the base approval flow instead of reissuing a scope request.
      return await dispatchApprovalManifest(state, opts, { begin: false })
    }
    return await dispatchFeedbackScopeManifest(state, opts, dispatchedManifest.feedback, { recordDispatch: false })
  }

  const validationError = validateScopeResultSemantics(scopeResult, progress)
  if (validationError) {
    // Preserve both round-trip files — never consumed on an invalid result.
    throw new Error(validationError)
  }

  // Valid — consume both files before acting.
  await unlinkIfExists(manifestPath)
  await unlinkIfExists(feedbackScopeResultPath(runDir))

  if (scopeResult.scope === 'header_source') {
    return await blockOnHeaderSourceFeedback(runDir, dispatchedManifest.feedback, currentSnapshot.sha256)
  }

  return await routeUserFeedbackToShards(state, opts, progress, scopeResult.affected_unit_ids, dispatchedManifest.feedback)
}

// I/O: consume `user_approval_result.json` for a v2/sharded run — approved,
// directly-scoped feedback (affected_unit_ids), or unscoped feedback (pauses
// for scope clarification, never guessing a shard).
//
// Critical 1 fix: `approved: true` is no longer trusted blindly. The digest
// `result.snapshot_sha256` if the caller supplied it, else the digest
// `spawn_manifest_user_approval.json` was last dispatched at — is compared
// against the CURRENT assembled digest. A mismatch means the plan changed
// (a shard rewrite/replan completed) since this approval was dispatched —
// the result is preserved (never unlinked), a durable stale event is
// recorded, and a fresh approval manifest is reissued at the current digest.
async function consumeApprovalResult(state, opts, progress, result) {
  const runDir = opts.runDir
  const approvalResultPath = join(runDir, 'user_approval_result.json')

  if (result.approved) {
    const dispatchedManifest = await readJson(join(runDir, 'spawn_manifest_user_approval.json'), null)
    const currentSnapshot = await materializeProgressSnapshot(runDir)
    const approvedSnapshotSha256 = typeof result.snapshot_sha256 === 'string'
      ? result.snapshot_sha256
      : (dispatchedManifest?.snapshot_sha256 ?? null)

    const approvedPresentationSha256 = result.checkpoint_presentation_sha256 ?? dispatchedManifest?.checkpoint_presentation?.sha256 ?? null
    if (approvedSnapshotSha256 !== currentSnapshot.sha256 || approvedPresentationSha256 !== (currentSnapshot.checkpoint_presentation?.sha256 ?? null)) {
      await appendEvent(runDir, {
        kind: 'user_approval_result_stale', stage: 'user_plan_approval', attempt: 1,
        id: `${approvedSnapshotSha256 ?? 'none'}::${currentSnapshot.sha256}`,
        approved_snapshot_sha256: approvedSnapshotSha256, current_snapshot_sha256: currentSnapshot.sha256,
        timestamp: nowIso(),
      })
      await debugAppend(runDir, formatProblemEntry(nowIso(),
        `user_approval_result.json approves a stale snapshot (approved=${approvedSnapshotSha256 ?? '(unknown)'}, current=${currentSnapshot.sha256}) — the plan changed since this approval was dispatched`,
        'Moving the stale result out of the consumable path and reissuing the approval manifest at the current digest — an approval must never be laundered through a later, unrelated digest match.',
      ))
      // Move stale approvals out of the consumable path: a digest-less result
      // must never become valid merely because a later manifest was reissued.
      await rename(approvalResultPath, join(runDir, `user_approval_result.stale.${currentSnapshot.sha256.slice(0, 12)}.json`))
      return await dispatchApprovalManifest(state, opts, { begin: false })
    }

    await unlinkIfExists(approvalResultPath)
    return await completeApproval(state, opts)
  }

  await unlinkIfExists(approvalResultPath)

  const feedback = result.feedback || ''
  const unitIds = Array.isArray(result.affected_unit_ids)
    ? result.affected_unit_ids.filter((id) => typeof id === 'string' && id.length > 0)
    : []

  if (unitIds.length > 0) {
    return await routeUserFeedbackToShards(state, opts, progress, unitIds, feedback)
  }

  await debugAppend(runDir, formatDebugEntry(nowIso(), 'user_plan_approval:feedback_unscoped', { feedbackLength: feedback.length }))
  return await dispatchFeedbackScopeManifest(state, opts, feedback, { recordDispatch: true })
}

// I/O: the coverage-contract v2 user_plan_approval stage.
async function runV2Approval(state, opts, progress) {
  const { task } = state
  const runDir = opts.runDir
  await assertV2ApprovalReady(task, runDir, progress)

  if (task.stages.user_plan_approval.status !== 'in_progress') {
    return await dispatchApprovalManifest(state, opts, { begin: true })
  }

  const scopeResult = await readJson(feedbackScopeResultPath(runDir), null)
  if (scopeResult) {
    return await consumeFeedbackScopeResult(state, opts, progress, scopeResult)
  }

  const approvalResult = await readJson(join(runDir, 'user_approval_result.json'), null)
  if (approvalResult) {
    return await consumeApprovalResult(state, opts, progress, approvalResult)
  }

  if (existsSync(feedbackScopeManifestPath(runDir))) {
    const existingManifest = await readJson(feedbackScopeManifestPath(runDir), null)
    return await dispatchFeedbackScopeManifest(state, opts, existingManifest?.feedback ?? '', { recordDispatch: false })
  }

  return await dispatchApprovalManifest(state, opts, { begin: false })
}

// ── Entry point ──────────────────────────────────────────────────────────

/**
 * I/O: the user_plan_approval stage. Dispatches to the v1 (legacy monolithic
 * progress) or v2 (canonical/sharded progress) flow based on the CURRENT
 * progress repository format — both always materialize and publish an
 * immutable content-addressed snapshot; neither ever publishes a mutable
 * legacy root path (progressRepository.readProgress/materializeProgressSnapshot
 * already branch on format uniformly).
 *
 * @param {{ taskPath: string, runPath: string, task: object, run: object }} state
 * @param {{ runDir: string }} opts
 */
export async function runProgressApprovalStage(state, opts) {
  const { task, run } = state
  if (task.stages.user_plan_approval.status === 'completed') return state

  const skipConfirm = task.flags?.skip_confirm || process.env.QA_BROWSER_SKIP_CONFIRM === 'true'
  const progress = await readProgress(opts.runDir)
  if (skipConfirm) {
    if (progress.format === 'sharded') {
      await assertV2ApprovalReady(task, opts.runDir, progress)
    }
    const { task: t1, run: r1 } = await beginStageWithEvent(task, run, 'user_plan_approval', { runDir: opts.runDir })
    await debugAppend(opts.runDir, formatDebugEntry(nowIso(), 'user_plan_approval:skipped', { reason: 'skip_confirm' }))
    return await completeApproval({ ...state, task: t1, run: r1 }, opts)
  }

  return progress.format === 'sharded'
    ? await runV2Approval(state, opts, progress)
    : await runLegacyApproval(state, opts)
}
