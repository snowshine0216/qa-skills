// Pure: an append-only, attempt/generation-fenced per-unit check journal (ADR 0024
// decision 8 / plan D7, Task 6). A journal is a plain array of check events, oldest
// first. appendCheckEvent NEVER mutates the array (or any event) passed in — it always
// returns a NEW array; on rejection (unknown status, missing check_id, stale generation,
// insufficient terminal evidence) it throws and the caller's original journal reference
// is untouched.
//
// Two orthogonal concerns live here because both are journal-shape invariants, not
// business logic a caller could get wrong: (1) a terminal check (pass/fail/blocked)
// must carry redacted evidence before the transition is recorded — enforced INSIDE
// appendCheckEvent so no caller can bypass it; (2) a shared "setup" event's fail/blocked
// status blocks remaining checks in the unit, while a "value" event's fail never does —
// queried via isUnitBlockedBySetup/canRunMoreChecks so the dispatcher (scenarioRunner.mjs
// / atomicUnitCommit.mjs) can decide whether to keep going without re-deriving the rule.
import { redactEvidenceObject } from '../defect-detection/defectFingerprint.mjs'

export const CHECK_STATUSES = Object.freeze([
  'pending', 'in_progress', 'pass', 'fail', 'blocked', 'flaky', 'invalidated', 'conditional',
])

// A terminal check requires redacted evidence (spec: "Pass records observed result plus
// evidence; fail records the mismatch ...; blocked records concrete dependency/setup
// evidence."). flaky/invalidated are NOT included — they are follow-on classifications
// derived from prior terminal evidence (retryClassifier.mjs), not a fresh terminal claim.
export const TERMINAL_CHECK_STATUSES = Object.freeze(['pass', 'fail', 'blocked'])

// Pure: is `evidence` non-empty? Accepts a non-blank string or a non-empty object/array —
// mirrors the shapes redactEvidenceObject already knows how to walk.
export function hasSufficientEvidence(evidence) {
  if (evidence == null) return false
  if (typeof evidence === 'string') return evidence.trim().length > 0
  if (Array.isArray(evidence)) return evidence.length > 0
  if (typeof evidence === 'object') return Object.keys(evidence).length > 0
  return false
}

function maxGeneration(journal) {
  return journal.reduce((max, e) => Math.max(max, Number.isInteger(e.generation) ? e.generation : 1), 0)
}

function rejectedError(message, code) {
  const err = new Error(message)
  err.code = code
  return err
}

// Pure: append one check-state-transition event. `journal` and the returned value are
// both plain arrays of event objects `{ check_id, status, kind, attempt, generation,
// evidence, ts }`. `kind` defaults to 'value' — pass 'setup' for a unit's shared
// setup/dependency check so isUnitBlockedBySetup can distinguish it.
export function appendCheckEvent(journal, event) {
  const base = Array.isArray(journal) ? journal : []
  if (!event || typeof event.check_id !== 'string' || event.check_id.length === 0) {
    throw rejectedError('appendCheckEvent: event.check_id is required', 'CHECK_ID_REQUIRED')
  }
  if (!CHECK_STATUSES.includes(event.status)) {
    throw rejectedError(`appendCheckEvent: invalid status "${event.status}" for check ${event.check_id}`, 'INVALID_STATUS')
  }

  const generation = Number.isInteger(event.generation) ? event.generation : 1
  const currentMax = maxGeneration(base)
  if (generation < currentMax) {
    throw rejectedError(
      `appendCheckEvent: stale generation ${generation} < current ${currentMax} for check ${event.check_id} — rejected, not silently accepted`,
      'STALE_GENERATION',
    )
  }

  if (TERMINAL_CHECK_STATUSES.includes(event.status) && !hasSufficientEvidence(event.evidence)) {
    throw rejectedError(
      `appendCheckEvent: terminal status "${event.status}" for check ${event.check_id} requires evidence before the transition is recorded`,
      'EVIDENCE_REQUIRED',
    )
  }

  const entry = {
    check_id: event.check_id,
    status: event.status,
    kind: event.kind ?? 'value',
    attempt: Number.isInteger(event.attempt) ? event.attempt : 1,
    generation,
    evidence: event.evidence != null ? redactEvidenceObject(event.evidence) : null,
    ts: event.ts ?? new Date().toISOString(),
  }
  return [...base, entry]
}

// Pure: true when a 'setup'-kind event has journaled fail/blocked — a shared setup or
// dependency failure blocks the rest of the unit's checks. A 'value'-kind failure never
// contributes here (value-specific failures are non-blocking by design).
export function isUnitBlockedBySetup(journal) {
  return (journal || []).some((e) => e.kind === 'setup' && (e.status === 'fail' || e.status === 'blocked'))
}

// Pure: the inverse convenience predicate the dispatcher checks before running/queuing
// the unit's next check.
export function canRunMoreChecks(journal) {
  return !isUnitBlockedBySetup(journal)
}

// ── Task 7 — coverage-contract v3 unit events (same append-only journal rules) ──
//
// The EXACT ten-state unit vocabulary from the execution contract (plan-
// constraints "Execution contract, scheduling, and run accounting"). All run
// tallies are DERIVED from this one journal (statusAggregate.aggregateV3Run) —
// never counted anywhere else.
export const V3_UNIT_STATUSES = Object.freeze([
  'pending', 'running', 'pass', 'fail', 'conditional', 'deferred',
  'manual_required', 'blocked', 'unsupported', 'cancelled',
])

// Terminal unit claims require redacted evidence before the transition is
// recorded — same invariant appendCheckEvent enforces for v2 checks.
export const V3_TERMINAL_UNIT_STATUSES = Object.freeze(['pass', 'fail', 'blocked', 'unsupported'])

// The statuses that no longer occupy a SCHEDULING slot: the unit either finished or was
// explicitly taken out of play. A superset of V3_TERMINAL_UNIT_STATUSES — `cancelled` and
// `deferred` are settled without an evidence-bearing terminal claim, because neither is a
// verdict about the product. `conditional` is deliberately absent: a dormant canary is not
// terminal (it may still activate), though it is not runnable either.
//
// Three modules had their own private copy of this set — campaignScheduler, v3ExecutionRuntime
// and (briefly) unitReachability. They agreed, but nothing made them agree, and a taxonomy
// change that touched one would have silently skewed the others.
export const V3_SCHEDULING_TERMINAL = Object.freeze(
  new Set(['pass', 'fail', 'blocked', 'unsupported', 'cancelled', 'deferred']),
)

// Pure: append one v3 unit-state event. Append-only and immutable — always
// returns a NEW array; rejection throws and leaves the caller's journal
// untouched. `reason` carries typed propagation causes ('fixture', 'reset',
// 'master-failed', activation reasons) so metrics/aggregation can derive
// fixture-block rates from the journal alone.
//
// `attempt` records WHICH execution attempt of this unit produced the event, so
// ingestV3Results can tell a superseding result from a re-read of the same one
// (a corrected executor bumps meta.json's attempt; the journal must be able to
// see that). It defaults to 1 — a journal written before this field existed
// reads as attempt 1, which is what those events were. A DERIVED event (one unit
// blocked because ANOTHER failed) is recorded as attempt 0: it is not an
// execution attempt of this unit at all, so any real result the unit later
// produces (attempt >= 1) legitimately supersedes it.
export function appendUnitEvent(journal, event) {
  const base = Array.isArray(journal) ? journal : []
  if (!event || typeof event.unit_id !== 'string' || event.unit_id.length === 0) {
    throw rejectedError('appendUnitEvent: event.unit_id is required', 'UNIT_ID_REQUIRED')
  }
  if (!V3_UNIT_STATUSES.includes(event.status)) {
    throw rejectedError(`appendUnitEvent: invalid status "${event.status}" for unit ${event.unit_id}`, 'INVALID_STATUS')
  }
  if (V3_TERMINAL_UNIT_STATUSES.includes(event.status) && !hasSufficientEvidence(event.evidence)) {
    throw rejectedError(
      `appendUnitEvent: terminal status "${event.status}" for unit ${event.unit_id} requires evidence before the transition is recorded`,
      'EVIDENCE_REQUIRED',
    )
  }
  return [...base, {
    unit_id: event.unit_id,
    status: event.status,
    reason: event.reason ?? null,
    attempt: Number.isInteger(event.attempt) ? event.attempt : 1,
    evidence: event.evidence != null ? redactEvidenceObject(event.evidence) : null,
    ts: event.ts ?? new Date().toISOString(),
  }]
}

// Pure: the attempt a unit's latest journal event claims. An event written before
// the `attempt` field existed counts as attempt 1.
export function journaledAttempt(journal, unitId) {
  const list = journal || []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].unit_id === unitId) return Number.isInteger(list[i].attempt) ? list[i].attempt : 1
  }
  return 0
}

// Pure: the most recent event journaled for one check_id, or null.
export function latestEventForCheck(journal, checkId) {
  const list = journal || []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    if (list[i].check_id === checkId) return list[i]
  }
  return null
}

// Pure: check_id -> latest event, insertion order of first appearance.
export function latestEventsByCheck(journal) {
  const map = new Map()
  for (const e of journal || []) map.set(e.check_id, e)
  return map
}
