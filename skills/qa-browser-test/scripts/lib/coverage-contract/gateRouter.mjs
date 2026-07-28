// Pure: routes coverage-contract structural gate violations
// (coverageValidator.validateProjection's output) by OWNERSHIP — Task 15
// (Increment 3, "Route structural gate failures by ownership"). Every
// violation kind coverageValidator.mjs can report is bucketed into exactly
// one of three disjoint outcomes:
//
//   - shardDefects   — a defect attributable to ONE progress shard, via the
//                       violating unit's shard membership in `progressLayout`
//                       (unit/check/fixture/dependency/parity violations that
//                       name a `unit_id` this layout actually owns). These
//                       are the ONLY violations that may ever consume PLANNER
//                       retry budget — buildShardRewriteRequests turns them
//                       into a scoped rewrite request for the SAME wave
//                       machine Task 13 built (pipeline/progressPlanningStage.
//                       mjs), never a whole-stage reset — UNLESS the shard has
//                       already exhausted its own GATE-round budget (see
//                       buildShardRewriteRequests below), in which case it
//                       escalates into shardedGateRouting.mjs's STOP path.
//   - sourceBlockers  — `unresolved_oracle`: the defect lives in the
//                       ORIGINAL QA plan text (an empty oracle), not in the
//                       projection at all. No shard rewrite can ever fix
//                       this — the source plan itself needs a human edit.
//   - internalDefects — everything else: an aggregate-only violation
//                       (`count_mismatch`, which names no unit at all), or a
//                       unit-scoped violation naming a unit this
//                       progressLayout does not recognize. For a progress
//                       store that already passed validateCanonicalProgress
//                       (see reviewStage.mjs's layered gate — that repository
//                       validation runs BEFORE this classification ever
//                       sees a violation) this should not normally happen,
//                       but it is never silently misrouted if it somehow
//                       does — it signals a bug in the manifest-freeze/
//                       scaffold pipeline itself, not something an ordinary
//                       planner rewrite of shard prose can resolve.
//
// All three buckets stay NON-WAIVABLE (ADR 0024 decision 10, unchanged) —
// this module only decides ownership/retriability, never whether a
// violation may be skipped. Only sourceBlockers, internalDefects, and a
// shard that has exhausted its GATE-round budget ever STOP the run;
// review/shardedGateRouting.mjs's routeShardedGateViolation is what enforces
// that.

import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { computeRewriteRequestId, sortUnitIdsInShardOrder } from '../pipeline/progressPlanningStage.mjs'
import { countRewriteRoundsFor, findActiveRewriteEvent, rewriteRequestFromEvent } from '../unit-commit/rewriteRequestEvents.mjs'

// Violation kinds coverageValidator.mjs's validateUnit/validateParity attach
// a `detail.unit_id` to — every one of these can, in principle, be
// attributed to the shard that owns that unit. `unresolved_oracle` is
// handled separately (a source blocker, never shard-owned, even though it
// carries a `source_scenario_id` rather than a `unit_id`). `count_mismatch`
// is deliberately absent — it is always an aggregate-only violation.
const UNIT_SCOPED_KINDS = new Set([
  'missing_unit', 'missing_check', 'wrong_fixture', 'bad_dependency', 'projection_parity',
])

// This module's origin tag for every `review_rewrite_requested` event it
// persists — see rewriteRequestEvents.mjs's doc comment for why the shared
// round-counting helpers need this to stay independent of
// shardedReviewStage.mjs's own ('review'-origin) rounds.
const GATE_ORIGIN = 'gate'

// Task 15 post-review fix (Critical 1) — "after 3 gate-originated rounds for
// a shard, escalate to STOP." Closes a digest-drift loop that is otherwise
// unbounded: a planner-unfixable defect (e.g. a check_id the manifest itself
// declares twice for one unit — projection_parity's `duplicate_check`, which
// lives entirely in manifest-owned, planner-IMMUTABLE prose per
// progressEditPolicy.mjs's IMMUTABLE_SECTIONS/checksViolations) still lets
// the planner "successfully" promote an edit (Setup text changes; the
// defect itself cannot) — so the shard's digest keeps drifting, each drift
// looks like a brand-new occurrence to `findActiveRewriteEvent`, and without
// this cap the round/requestId keeps resetting forever, burning one planner
// spawn per gate-check cycle with no bound. Same numeric value as
// shardedReviewStage.mjs's MAX_REVIEW_ROUNDS_PER_SHARD, independently
// defined and independently counted (rewriteRequestEvents.mjs's
// origin-scoped filter) — mirrors this codebase's existing pattern of
// several separately-defined "3"s (MAX_PLANNER_ATTEMPTS, MAX_SPAWN_ATTEMPTS,
// MAX_REVIEW_DISPATCH_ATTEMPTS) rather than one shared constant.
export const MAX_GATE_ROUNDS_PER_SHARD = 3

function violationUnitId(violation) {
  return violation?.detail?.unit_id ?? null
}

// Pure: the id of the shard owning `unitId` per `progressLayout.shards` —
// the SAME `{ id, unit_ids, ... }` shape validateCanonicalProgress /
// initializeProgressStore return under `.shards` — or null when no shard
// owns it.
function findOwnerShardId(progressLayout, unitId) {
  const shard = (progressLayout?.shards || []).find((s) => (s.unit_ids || []).includes(unitId))
  return shard ? shard.id : null
}

/**
 * Pure: classify coverageValidator.validateProjection's `violations[]` into
 * `{ shardDefects, sourceBlockers, internalDefects }`.
 *
 * @param {Array<{kind:string, detail:object}>} violations
 * @param {{ shards: Array<{ id: string, unit_ids: string[] }> }} progressLayout
 *   the SAME `{ shards: [...] }` shape validateCanonicalProgress returns —
 *   used ONLY to look up ownership, never mutated.
 * @returns {{ shardDefects: Array, sourceBlockers: Array, internalDefects: Array }}
 *   `shardDefects` entries are the original violation object plus a
 *   `shardId` field; `sourceBlockers`/`internalDefects` entries are
 *   returned unchanged.
 */
export function classifyGateViolations(violations, progressLayout) {
  const shardDefects = []
  const sourceBlockers = []
  const internalDefects = []

  for (const violation of violations || []) {
    if (violation.kind === 'unresolved_oracle') {
      sourceBlockers.push(violation)
      continue
    }
    const unitId = UNIT_SCOPED_KINDS.has(violation.kind) ? violationUnitId(violation) : null
    const shardId = unitId ? findOwnerShardId(progressLayout, unitId) : null
    if (shardId) {
      shardDefects.push({ ...violation, shardId })
    } else {
      internalDefects.push(violation)
    }
  }

  return { shardDefects, sourceBlockers, internalDefects }
}

// ── Shard-scoped rewrite requests ───────────────────────────────────────────

function groupByShardId(shardDefects) {
  const byShardId = new Map()
  for (const defect of shardDefects) {
    byShardId.set(defect.shardId, [...(byShardId.get(defect.shardId) || []), defect])
  }
  return byShardId
}

function findShard(progressLayout, shardId) {
  return (progressLayout?.shards || []).find((s) => s.id === shardId)
}

// Pure: human-readable, non-waivable feedback for one shard's grouped gate
// defects — the shard-scoped analog of review/coverageGate.mjs's v1/legacy
// handleGateViolation feedback text.
function buildGateFeedback(defects) {
  const lines = [
    '## Structural Gate Violation (non-waivable)',
    '',
    "This shard's projection does not exactly match coverage_execution_manifest.json for the",
    'unit(s) below. This is a structural defect, not a matter of reviewer taste — it can never',
    'be waived by any operator choice. Regenerate the affected unit(s) so every check, fixture,',
    'dependency, and count matches the manifest exactly.',
    '',
  ]
  for (const d of defects) lines.push(`- **${d.kind}**: ${JSON.stringify(d.detail)}`)
  return lines.join('\n')
}

// Pure: build a FRESH gate-origin rewrite request for one shard's grouped
// defects — `priorGateRounds` (already computed by the caller) becomes this
// request's `reviewRound`.
function buildFreshRequest(shardId, defects, shard, priorGateRounds) {
  const unitIds = [...new Set(defects.map((d) => violationUnitId(d)).filter(Boolean))]
  const allowedUnitIds = sortUnitIdsInShardOrder(unitIds, shard.unit_ids)
  const feedback = buildGateFeedback(defects)
  const baseShardSha256 = sha256Bytes(shard.text)
  const reviewRound = priorGateRounds + 1
  const requestId = computeRewriteRequestId({ shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256 })
  return { requestId, shardId, allowedUnitIds, feedback, reviewRound, baseShardSha256, requestedBy: GATE_ORIGIN, isNew: true }
}

/**
 * Pure: turn CLASSIFIED shard defects (classifyGateViolations' `shardDefects`
 * bucket — each already carrying `.shardId`) into ONE Task-13-shaped
 * rewriteRequest per affected shard, ready for the caller to persist (a
 * fresh occurrence, `isNew: true`) or reuse as-is (an already-active GATE
 * occurrence for this exact digest, `isNew: false` — the caller must NOT
 * re-append its event). `events` is the run's current events.jsonl content
 * (a plain array — no I/O happens here) — used to detect an already-active
 * GATE-origin request for the shard's CURRENT canonical bytes (so a
 * repeated call for the SAME unresolved defect reuses the SAME requestId
 * instead of minting a fresh one) and to enforce the per-shard GATE-round
 * cap (Critical 1 — see MAX_GATE_ROUNDS_PER_SHARD's doc comment).
 *
 * A shard whose GATE-origin round count is already at
 * MAX_GATE_ROUNDS_PER_SHARD when a FRESH round would otherwise be needed
 * (no active request for the current digest) is routed into `exhausted`
 * instead of `requests` — the caller (review/shardedGateRouting.mjs's
 * routeShardedGateViolation) escalates this to the same non-waivable STOP
 * path `sourceBlockers`/`internalDefects` use, never a 4th dispatch.
 *
 * `allowedUnitIds` is the DISTINCT set of violating unit ids for that shard,
 * sorted into the shard's own order (sortUnitIdsInShardOrder) — never the
 * shard's full membership, so an unaffected sibling unit in the same shard
 * is never reopened for editing. `baseShardSha256` is the shard's CURRENT
 * canonical bytes (sha256Bytes(shard.text)). Every entry carries
 * `requestedBy: 'gate'` (Important 2's origin marker) so this module's own
 * rounds/active-lookups — and shardedReviewStage.mjs's SEPARATE,
 * independently-counted review rounds — never cross-consume each other's
 * budget (rewriteRequestEvents.mjs's origin-scoped filter).
 *
 * Throws a descriptive Error (never a raw TypeError) if a shardDefect names
 * a `shardId` this `progressLayout` does not contain — a caller-contract
 * violation (classifyGateViolations and progressLayout have drifted apart),
 * not a legitimate state to silently paper over.
 *
 * @param {Array<{kind:string, detail:object, shardId:string}>} shardDefects
 * @param {{ shards: Array<{ id: string, unit_ids: string[], text: string }> }} progressLayout
 * @param {Array<object>} [events]
 * @returns {{
 *   requests: Array<{ requestId: string, shardId: string, allowedUnitIds: string[], feedback: string, reviewRound: number, baseShardSha256: string, requestedBy: 'gate', isNew: boolean }>,
 *   exhausted: Array<{ shardId: string, defects: Array, gateRounds: number }>,
 * }}
 */
export function buildShardRewriteRequests(shardDefects, progressLayout, events = []) {
  const requests = []
  const exhausted = []
  for (const [shardId, defects] of groupByShardId(shardDefects)) {
    const shard = findShard(progressLayout, shardId)
    if (!shard) {
      throw new Error(`buildShardRewriteRequests: no shard "${shardId}" in progressLayout — classifyGateViolations and progressLayout have drifted apart`)
    }
    const baseShardSha256 = sha256Bytes(shard.text)

    const active = findActiveRewriteEvent(events, shardId, baseShardSha256, GATE_ORIGIN)
    if (active) {
      requests.push({ ...rewriteRequestFromEvent(active), isNew: false })
      continue
    }

    const priorGateRounds = countRewriteRoundsFor(events, shardId, GATE_ORIGIN)
    if (priorGateRounds >= MAX_GATE_ROUNDS_PER_SHARD) {
      exhausted.push({ shardId, defects, gateRounds: priorGateRounds })
      continue
    }

    requests.push(buildFreshRequest(shardId, defects, shard, priorGateRounds))
  }
  return { requests, exhausted }
}
