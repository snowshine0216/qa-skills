// Pure I/O layer: idempotent JSONL append for stage lifecycle events.
// Reads/writes <runDir>/events.jsonl — one JSON object per line.
import { readFile, appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildStartEvent, buildEndEvent } from '../../../../../lib/cost-tracker/index.mjs'
import { withCommitLock } from './commitLock.mjs'
import { assertLaneAuthenticationIdle } from '../browser-session/laneAuthenticationClaim.mjs'
import { buildArtifactReadyEvent } from '../coverage-contract/producerIdentity.mjs'
import { buildSchedulerWaitEvent } from '../coverage-contract/schedulerWaitReason.mjs'

const EVENTS_FILE = 'events.jsonl'
// Idempotency key. Optional `id` lets event kinds carrying their own identifier
// (scenario_start, scenario_end, progress) key uniquely without colliding with
// legacy stage-level events whose id is absent.
function idempotencyKey(event) {
  const idPart = (event.id !== undefined && event.id !== null) ? `::${event.id}` : ''
  const unitKindPart = event.unit_kind ? `::${event.unit_kind}` : ''
  return `${event.kind}::${event.stage}::${event.attempt}${idPart}${unitKindPart}`
}
export async function readEvents(runDir, { strict = false } = {}) {
  let raw
  try {
    raw = await readFile(join(runDir, EVENTS_FILE), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw error
  }
  return raw.split('\n').flatMap((line, index) => {
    if (!line.trim()) return []
    try { return [JSON.parse(line)] } catch (error) {
      if (strict) {
        throw new Error(`Invalid events.jsonl at line ${index + 1}: ${error.message}`)
      }
      return []
    }
  })
}
const lifecycleKinds = (kind) => kind === 'object'
  ? { start: 'object_start', end: 'object_end', stalled: 'object_attempt_stalled' }
  : { start: 'scenario_start', end: 'scenario_end', stalled: 'scenario_attempt_stalled' }
export function resolveLatestActiveUnitStart(events, { kind, unitId }) {
  const kinds = lifecycleKinds(kind)
  let active
  for (const event of Array.isArray(events) ? events : []) {
    const eventId = event?.id ?? event?.scenario_id ?? event?.object_name
    if (eventId !== unitId) continue
    if (event.kind === kinds.start) active = event
    if ((event.kind === kinds.end || event.kind === kinds.stalled) && active?.attempt === event.attempt) {
      active = undefined
    }
  }
  return active
}
export function resolveActiveUnitStart(events, { kind, unitId, attempt }) {
  const active = resolveLatestActiveUnitStart(events, { kind, unitId })
  return active?.attempt === attempt ? active : undefined
}
// Lockless body — read-modify-write. Only safe to call while the commit lock is held.
async function appendEventLocked(runDir, event) {
  if (event.kind === 'scenario_start') await assertLaneAuthenticationIdle(runDir)
  const existing = await readEvents(runDir)
  const key = idempotencyKey(event)
  if (existing.some(e => idempotencyKey(e) === key)) return
  await appendFile(join(runDir, EVENTS_FILE), JSON.stringify(event) + '\n', 'utf8')
}
export async function appendEvent(runDir, event, { locked = false, commitClaim } = {}) {
  if (locked) return appendEventLocked(runDir, event)
  return withCommitLock(runDir, () => appendEventLocked(runDir, event), { claim: commitClaim })
}
export async function appendStartEvent(runDir, { stage, attempt = 1, timestamp }) {
  await appendEvent(runDir, buildStartEvent({ stage, attempt, timestamp }))
}
export async function appendEndEvent(runDir, { stage, attempt = 1, timestamp }) {
  await appendEvent(runDir, buildEndEvent({ stage, attempt, timestamp }))
}
export async function appendScenarioStartEvent(runDir, { stage, attempt = 1, scenario_id, timestamp, outputPath }, opts = {}) {
  await appendEvent(runDir, {
    kind: 'scenario_start', stage, attempt, id: scenario_id, scenario_id, timestamp,
    ...(outputPath !== undefined ? { output_path: outputPath } : {}),
  }, opts)
}
export async function appendScenarioEndEvent(runDir, { stage, attempt = 1, scenario_id, status, timestamp, canonicalResultSha256 }, opts = {}) {
  await appendEvent(runDir, {
    kind: 'scenario_end', stage, attempt, id: scenario_id, scenario_id, status, timestamp,
    ...(canonicalResultSha256 !== undefined ? { canonical_result_sha256: canonicalResultSha256 } : {}),
  }, opts)
}
export async function appendProgressEvent(runDir, { stage, attempt = 1, resume_count, timestamp }) {
  await appendEvent(runDir, {
    kind: 'progress', stage, attempt, id: String(resume_count), resume_count, timestamp,
  })
}
export async function appendObjectStartEvent(runDir, {
  stage, attempt = 1, object_name, timestamp, session, outputPath, unitKind = 'object',
}, opts = {}) {
  await appendEvent(runDir, {
    kind: 'object_start', stage, attempt, id: object_name, object_name, timestamp,
    unit_kind: unitKind,
    ...(session ? { session } : {}),
    ...(outputPath !== undefined ? { output_path: outputPath } : {}),
  }, opts)
}
export async function appendObjectEndEvent(runDir, {
  stage, attempt = 1, object_name, status, timestamp, canonicalResultSha256,
  unitKind = 'object',
}, opts = {}) {
  await appendEvent(runDir, {
    kind: 'object_end', stage, attempt, id: object_name, object_name, status, timestamp,
    unit_kind: unitKind,
    ...(canonicalResultSha256 !== undefined ? { canonical_result_sha256: canonicalResultSha256 } : {}),
  }, opts)
}

// Phase 4c (B2 / item 3): pairs with the existing `spawn` marker (appendSpawnEvent)
// to bracket a single-spawn stage's real agent working window — appended once the
// stage handler observes the subagent's output on a later resume, never at spawn
// time itself. No `id` needed: one agent per (stage, attempt) is the pairing key
// sumActiveSpawnMs (lib/cost-tracker/index.mjs) uses.
export async function appendAgentCompleteEvent(runDir, { stage, attempt = 1, timestamp }) {
  await appendEvent(runDir, { kind: 'agent_complete', stage, attempt, timestamp })
}

export async function appendSpawnEvent(runDir, { stage, attempt = 1, subagent, unit_id, manifest_path, timestamp }, opts = {}) {
  const id = unit_id ? `${stage}::${subagent}::${unit_id}::${attempt}` : `${stage}::${subagent}::${attempt}`
  await appendEvent(runDir, {
    kind: 'spawn',
    stage,
    attempt,
    id,
    subagent,
    ...(unit_id !== undefined ? { unit_id } : {}),
    manifest_path,
    timestamp,
  }, opts)
}

// coverage-contract v2 (Task 7, ADR 0024 decision 7): a producer unit's scratch artifact
// became ready — the `requires_artifact` signal a typed-dependency consumer's eligibility
// check (coverage-contract/scheduler.mjs isUnitEligible) looks for. id keyed on unit_id
// alone (not scratch_fingerprint) so a re-processed resume for the SAME (stage, attempt,
// unit_id) is a no-op even if the caller recomputes an identical fingerprint.
export async function appendArtifactReadyEvent(runDir, fields) {
  await appendEvent(runDir, buildArtifactReadyEvent(fields))
}
export async function appendSchedulerWaitEvent(runDir, fields, opts = {}) {
  await appendEvent(runDir, buildSchedulerWaitEvent(fields), opts)
}

// coverage-contract v2 (Task 7, ADR 0024 decision 6): a failure-triggered expansion
// decision (coverage-contract/scheduler.mjs activateAfterFailure) was computed — persists
// WHICH checks got activated and by which trigger, for a later stage to consume when it
// re-plans/re-dispatches. id keyed on trigger_check_id so re-processing the same trigger
// on resume never double-records the activation.
export async function appendChecksActivatedEvent(runDir, { stage, attempt = 1, trigger_check_id, activated_check_ids, timestamp }) {
  await appendEvent(runDir, {
    kind: 'checks_activated', stage, attempt, id: trigger_check_id, trigger_check_id, activated_check_ids, timestamp,
  })
}

// coverage-contract v2 (Task 14 — structured per-shard/header qualitative review):
// one review-dispatch attempt for ONE target (a progress shard id, or the literal
// string 'header'). id keyed on targetId alone — `attempt` (part of the shared
// idempotency key) is the caller's responsibility to count PER DIGEST (the review-
// dispatch attempt budget resets whenever `targetSha256` changes, i.e. the reviewed
// content changed since the last attempt), never a lifetime counter for the target.
export async function appendReviewDispatchedEvent(runDir, { attempt = 1, targetId, targetSha256, manifestPath, timestamp }) {
  await appendEvent(runDir, {
    kind: 'review_dispatched', stage: 'review', attempt, id: targetId,
    target_id: targetId, target_sha256: targetSha256, manifest_path: manifestPath, timestamp,
  })
}

// coverage-contract v2 (Task 13's test_plan rewrite-request record, Task 14's
// sharded review stage decides WHEN to emit one). Single source of truth for this
// event's shape so a rewrite request built by either module round-trips onto the
// identical persisted record — id keyed on requestId (progressPlanningStage.mjs's
// computeRewriteRequestId), so a re-emission of the SAME logical request (by either
// caller) is always a no-op, never a duplicate. `stage` is pinned to 'test_plan' —
// this event describes a rewrite dispatched TO the test_plan stage, regardless of
// which stage decided the rewrite was needed.
//
// `requestedBy` (Task 15 post-review fix, Important 2) — 'gate' | 'review' —
// is the origin marker unit-commit/rewriteRequestEvents.mjs's shared
// countRewriteRoundsFor/findActiveRewriteEvent read back (as `requested_by`)
// Origin-scoped budgets and the typed description payload survive durable replay.
export async function appendReviewRewriteRequestedEvent(runDir, { requestId, shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256, requestedBy, rewriteTarget, checkIds, basePresentationSha256, timestamp }, opts = {}) {
  if (rewriteTarget !== undefined && !['setup', 'description'].includes(rewriteTarget)) throw new Error('CHECKPOINT_REWRITE_TARGET_INVALID')
  if (rewriteTarget === 'description' && (!Array.isArray(checkIds) || !checkIds.length || !/^[a-f0-9]{64}$/.test(basePresentationSha256))) throw new Error('CHECKPOINT_REWRITE_TARGET_INVALID')
  await appendEvent(runDir, {
    kind: 'review_rewrite_requested', stage: 'test_plan', attempt: 1, id: requestId,
    request_id: requestId, shard_id: shardId, allowed_unit_ids: allowedUnitIds,
    feedback, review_round: reviewRound, base_shard_sha256: baseShardSha256,
    ...(rewriteTarget ? { rewrite_target: rewriteTarget } : {}),
    ...(checkIds ? { check_ids: checkIds } : {}),
    ...(basePresentationSha256 ? { base_presentation_sha256: basePresentationSha256 } : {}),
    ...(requestedBy !== undefined ? { requested_by: requestedBy } : {}),
    timestamp,
  }, opts)
}
