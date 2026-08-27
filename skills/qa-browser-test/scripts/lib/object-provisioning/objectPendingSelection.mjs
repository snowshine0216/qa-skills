// skills/qa-browser-test/scripts/lib/object-provisioning/objectPendingSelection.mjs
// Which Stage-5 objects still need dispatching, and how many times each has
// already been dispatched. Extracted from objectCreationStage.mjs's
// runObjectCreation, where every predicate below was a closure over the
// events array — reachable only by driving the whole stage through a real run
// directory. All of it is pure over (manifest, events), so it is unit-testable
// here.
import { hasFailedComponent } from './componentReadiness.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'

// Per-unit rework: status enum is the source of truth. Treat the legacy
// boolean `created: true` as equivalent to status='created' for backward compat
// with fixtures and runs that pre-date the manifest status migration.
export const TERMINAL_STATUSES = new Set(['created', 'partial', 'failed', 'blocked', 'out_of_scope'])

/**
 * Pure: per-object attempt count and next generation, from events.jsonl
 * `object_start` events (one per real dispatch —
 * markUnitDispatched/runStageMarkDispatched.mjs). Mirrors the execution stage's
 * scenario-side attemptCount (eligibilityInputs.mjs's buildEligibilityInputs).
 * Checklist 2 / Task 6 (fix A4): a component-scoped retry needs this to gate
 * its own 3-attempt budget, and `generationFor` threads a REAL,
 * strictly-increasing generation into each dispatch so the retry's own
 * object_start never collides with a prior attempt's idempotency key
 * (eventsLogger.mjs) — see buildObjectCreatorRequest's `generation` field.
 *
 * The kind/stage filter runs ONCE here rather than per lookup: both returned
 * closures are called once per candidate entry, so re-scanning the whole run's
 * event log inside each was quadratic in a long run's events for no benefit.
 */
export function buildAttemptCounter(events) {
  const dispatches = events.filter((e) => e.kind === 'object_start' && e.stage === 'object_creation')
  const eventKind = (event) => event.unit_kind === 'standalone_file'
    ? 'standalone_file' : 'strategy_object'
  const attemptCount = (name, kind = 'strategy_object') => dispatches
    .filter((event) => event.object_name === name && eventKind(event) === kind).length
  return { attemptCount, generationFor: (name, kind) => attemptCount(name, kind) + 1 }
}

/**
 * Pure. Checklist 2 / Task 6 (fix A4): a partial/failed entry whose authoritative components[]
 * carries at least one validated 'failed' component is RETRYABLE — up to the same
 * MAX_SPAWN_ATTEMPTS object_start budget scenarios already use — instead of permanently
 * terminal (the previous blanket `failed`/`partial` ∈ TERMINAL_STATUSES treatment). A
 * component-less partial/failed entry (no components[] at all — the pre-component-aware
 * shape, or a legacy/adapter entry) stays terminal: the regression pin for every run that
 * predates component-scoped retry. A fully-`created` entry never satisfies
 * hasFailedComponent by construction (deriveStatusFromComponents only derives 'created'
 * when every component is 'ready'), so it is never re-dispatched either.
 */
export function isRetryableComponentFailure(entry, attemptCount) {
  return (entry.status === 'partial' || entry.status === 'failed')
    && hasFailedComponent(entry)
    && attemptCount(entry.name) < MAX_SPAWN_ATTEMPTS
}

/**
 * Pure: does this entry still need a dispatch? The two disjuncts are mutually
 * exclusive by construction — 'partial' and 'failed' are both IN
 * TERMINAL_STATUSES, so an entry can never satisfy both.
 */
export function isPendingObject(entry, attemptCount) {
  return (!TERMINAL_STATUSES.has(entry.status) && entry.created !== true)
    || isRetryableComponentFailure(entry, attemptCount)
}

/**
 * Pure: every item in a legacy manifest, standalone files first — the order the
 * zero-findings prompt emits its items in.
 */
export function allManifestItems(objectsToCreate) {
  return [
    ...(objectsToCreate.standalone_files || []),
    ...(objectsToCreate.strategy_objects || []),
  ]
}

/**
 * Pure: did any real work land? Distinguishes "all items already done"
 * (re-entry → completed) from "nothing was ever pending" (first entry →
 * skipped). Driven by the SAME TERMINAL_STATUSES set isPendingObject consults,
 * rather than re-spelling its four members as a disjunction — so a fifth
 * terminal status cannot be added to one and missed by the other.
 */
export function anyItemTerminal(items) {
  return items.some((item) => TERMINAL_STATUSES.has(item.status) || item.created === true)
}

/** Pure: the pending standalone files and strategy objects, each in manifest order. */
export function splitPendingItems(objectsToCreate, attemptCount) {
  const pendingFor = (entry, kind) => isPendingObject(
    entry, (name) => attemptCount(name, kind),
  )
  return {
    standaloneFiles: (objectsToCreate.standalone_files || [])
      .filter((entry) => pendingFor(entry, 'standalone_file')),
    strategyObjects: (objectsToCreate.strategy_objects || [])
      .filter((entry) => pendingFor(entry, 'strategy_object')),
  }
}
