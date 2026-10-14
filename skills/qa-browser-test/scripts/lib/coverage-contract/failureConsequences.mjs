// skills/qa-browser-test/scripts/lib/coverage-contract/failureConsequences.mjs
// What FOLLOWS from one unit's result — split out of v3ExecutionRuntime.mjs under the
// qa-browser-test size ratchet when #469 grew it past its baseline.
//
// The seam is real and the dependency runs one way: v3ExecutionRuntime DISCOVERS results
// (reads them off disk, decides which supersede the journal) and records each unit's OWN
// event; this module decides what each result means for everything else. Nothing here reads
// the filesystem or imports the runtime back.
//
// Two mechanisms live here, deliberately separate — that separation IS #469:
//
//   PROPAGATION is POLICY. `failure_kind` is a propagation directive, not a cause: it
//   declares a blast radius, and campaignScheduler.propagationEventsForFailure applies it.
//   `unavailable` declares none at all.
//
//   CLOSURE is STRUCTURE. unitReachability.unreachableUnitEvents runs for EVERY kind: a unit
//   whose campaign-dependency chain can no longer reach `pass` has a determined outcome, not
//   a pending one. This is what makes a zero-blast-radius kind safe — without it an
//   `unavailable` master would strand its dependents `pending` forever (never runnable, and
//   `pending` blocks completion). `fixture` and `reset` already had that hole, which is the
//   deadlock behind #472.

import { appendUnitEvent, V3_SCHEDULING_TERMINAL } from './checkJournal.mjs'
import { deriveUnitStatuses } from './statusAggregate.mjs'
import { propagationEventsForFailure } from './campaignScheduler.mjs'
import { unreachableUnitEvents } from './unitReachability.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { eventsForView } from './scopedJournal.mjs'

// `failure_kind` is a PROPAGATION DIRECTIVE — see campaignScheduler.propagationEventsForFailure
// for what each one blocks. `unavailable` (#469) is the zero-blast-radius code: the one
// unit/persona/build this unit needed does not exist here, and no other unit learns anything
// from that. BCIN-8194 needed it three times (a missing USR_NoEmailPriv persona, a missing
// second server build, no mobile client on the host) and had to fake it with a hand-written
// reclassification note, because `environment` halts a run that is not broken and `fixture`
// blames whatever dashboard the unit happens to name.
export const FAILURE_KINDS = new Set([
  'product_assertion', 'fixture', 'reset', 'auth', 'environment', 'build_health', 'unavailable',
])

/**
 * Pure: `{ status, failureKind }` for one result.json.
 *
 * Every non-pass status must name its propagation directive. The message reports the status
 * it actually resolved, so a rejected `unsupported` result does not read as a "blocked
 * result" — the two are different operator instructions (`unsupported` means no retry of
 * this unit can ever succeed here).
 */
export function normalizedResult(result) {
  const { status, reason } = resolveScenarioStatus(result.status)
  if (status === 'pass') return { status, failureKind: null }
  const failureKind = result.failure_kind
  if (!FAILURE_KINDS.has(failureKind)) {
    const detail = reason ? ` (${reason})` : ''
    throw new Error(`coverage-contract v3 ${status} result requires a typed failure_kind${detail}`)
  }
  return { status, failureKind }
}

// A derived event is recorded at attempt 0 — it is not an execution attempt of the unit it
// lands on, so the unit's own later result (attempt >= 1) supersedes it and ingestV3Results
// will re-ingest. That is what makes a falsely-propagated block self-correcting instead of
// permanent.
export function appendDerived(events, event, sourceUnitId, blockerId) {
  return appendUnitEvent(events, {
    ...event,
    attempt: 0,
    ...(V3_SCHEDULING_TERMINAL.has(event.status) && event.evidence == null
      ? { evidence: { derived_from: sourceUnitId, reason: event.reason,
        ...(blockerId ? { blocker_id: blockerId } : {}) } }
      : {}),
  })
}

// Pure: the #471 record for one failure whose fan-out depended on ingestion ORDER. Non-empty
// `spared_unit_ids` means those units escaped the fan-out only because they were already
// terminal when this result landed — ingest the same result earlier and they would have been
// blocked instead. In BCIN-8194 five healthy Library units, including a 24-check P1, survived
// exactly this way, and the only trace of it was a note the operator wrote by hand.
function recordOrderSensitivity(document, unitId, failureKind, sparedUnitIds) {
  if (sparedUnitIds.length === 0) return document
  console.warn(
    `[coverage-contract v3] ORDER-SENSITIVE fan-out: ${unitId} (${failureKind}) would have ` +
    `blocked ${sparedUnitIds.join(', ')} had it been ingested earlier; they were already ` +
    `terminal, so this run kept them. Recorded in coverage_v3_unit_journal.json.`,
  )
  return {
    ...document,
    order_sensitivity: [
      ...(document.order_sensitivity ?? []),
      {
        failed_unit_id: unitId,
        failure_kind: failureKind,
        spared_unit_ids: [...sparedUnitIds],
        ts: new Date().toISOString(),
      },
    ],
  }
}

function withPauseCause(document, unit, result, failureKind, pauseRun, derivedHoldIds) {
  if (!pauseRun) return document
  const blockerId = result.blocker_id ?? `legacy_unattributed:${unit.unit_id}:${failureKind}`
  const existing = document.pause_causes ?? []
  if (existing.some((cause) => cause.blocker_id === blockerId)) return { ...document, paused: true }
  return { ...document, paused: true, pause_causes: [...existing, {
    blocker_id: blockerId, source_unit_id: unit.unit_id, failure_kind: failureKind,
    provenance: result.blocker_id ? 'controller' : 'legacy_unattributed', state: 'confirmed',
    derived_hold_ids: derivedHoldIds,
  }] }
}

/**
 * I/O-free: the journal document after one unit's result has had its consequences applied —
 * the kind's declared propagation, then reachability closure, then the order-sensitivity
 * record. A `pass` has no consequences beyond its own event (canary activation belongs to
 * the runtime, which owns budget).
 */
export function applyFailurePropagation(view, document, unit, result) {
  const { status, failureKind } = normalizedResult(result)
  if (status === 'pass') return document

  const sourceBlockerId = result.blocker_id ?? `legacy_unattributed:${unit.unit_id}:${failureKind}`
  if ((document.pause_cause_history ?? []).some((entry) => (
    entry.type === 'pause_cause_resolved' && entry.blocker_id === sourceBlockerId
  ))) return document

  const propagated = propagationEventsForFailure(view, deriveUnitStatuses(view, eventsForView(view, document.events)), {
    unit_id: unit.unit_id,
    failure_kind: failureKind,
    // Opt-in escape hatch: a result may declare `fixture_block_scope: "global"` to fan a
    // fixture failure out across every surface, as the scheduler did unconditionally before
    // Phase 1a. Absent means surface-scoped.
    fixture_block_scope: result.fixture_block_scope,
  })
  const propagatedEvents = propagated.events.reduce(
    (all, event) => appendDerived(all, event, unit.unit_id, sourceBlockerId),
    document.events,
  )
  const events = unreachableUnitEvents(view, deriveUnitStatuses(view, eventsForView(view, propagatedEvents))).reduce(
    (all, event) => appendDerived(all, event, unit.unit_id, sourceBlockerId),
    propagatedEvents,
  )
  return recordOrderSensitivity(
    withPauseCause({ ...document, events }, unit, result, failureKind, propagated.pauseRun,
      [...new Set(events.slice(document.events.length).map((event) => event.unit_id))]),
    unit.unit_id,
    failureKind,
    propagated.orderSensitive ?? [],
  )
}
