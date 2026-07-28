// Task 4 (fix A2, part 2) — ONE shared eligibility predicate for serial AND parallel
// scenario selection (pipeline/executionStage.mjs's runExecution). Before this module
// existed, parallel
// selection ran every candidate through `isUnblocked` (typed dependencies / setup-block /
// matrix chapter-gate) while serial's selection was a bare `candidates.find(...)` that
// never consulted any of that — a serial v2 run could dispatch a unit whose
// `requires_pass` producer had not passed. `evaluateUnitEligibility` composes the
// existing pure pieces (scheduler.mjs's `isUnitEligible`, scenarioRunner.mjs's
// `filterByIds`) behind ONE reason-coded gate; `selectEligibleUnits` mirrors
// scenarioRunner.mjs's `selectUnblockedBatch` ordered take-first-`limit` window contract
// while also recording WHY each evaluated-but-skipped candidate was blocked. Every export
// here is a pure function of its arguments — no I/O, no scheduler.mjs internals touched.
import { isUnitEligible } from './scheduler.mjs'
import { filterByIds } from '../scenario-execution/scenarioRunner.mjs'
import { findUnmetObjectRequirement } from './objectRequirements.mjs'

function statusOf(statusById, id) {
  if (statusById instanceof Map) return statusById.get(id)
  return statusById?.[id]
}

function isPendingOrError(status) {
  return status === 'pending' || status === 'error'
}

// Pure: which single dependency edge (if any) in `dependencyView` is unmet right now?
// Reuses `isUnitEligible` PER EDGE — one edge at a time — rather than reimplementing
// isDependencySatisfied's requires_pass/requires_artifact matching, so the exact same
// scheduler.mjs semantics decide the answer. Returns the FIRST unmet edge in list order
// (deterministic — a unit with several unmet edges reports on just one).
function findUnmetDependency(dependencyView, statusById, events) {
  const deps = dependencyView?.dependencies || []
  return deps.find((dep) => !isUnitEligible({ ...dependencyView, dependencies: [dep] }, statusById, events))
}

function terminalStateReason(status) {
  return { code: 'TERMINAL_STATE', detail: { status: status ?? null } }
}

function filteredOutReason(filters) {
  return { code: 'FILTERED_OUT', detail: { filter: filters } }
}

function retryExhaustedReason(attempts, cap) {
  return { code: 'RETRY_EXHAUSTED', detail: { attempts, cap } }
}

// Task 5 (checklist 2, fix A4): `detail` is whatever findUnmetObjectRequirement (
// objectRequirements.mjs) already produced for the first unmet requirement — object,
// optional component_id/capability, the named component's status, and the object's own
// derived status. Composed the same way every other reason-builder here just wraps its
// caller-supplied detail, not recomputed.
function objectComponentNotReadyReason(detail) {
  return { code: 'OBJECT_COMPONENT_NOT_READY', detail }
}

// Review finding #1 on Task 4: SETUP_BLOCKED used to name only the unit id, discarding
// WHICH check journaled the setup fail/blocked — the caller (eligibilityInputs.mjs's
// computeSetupBlockedUnits, via findBlockingSetupCheck below) now resolves the actual
// journal entry and passes it through as `setupBlocked`; `?.` tolerates a bare truthy
// value (e.g. legacy `true`) by reporting null/null rather than throwing.
function setupBlockedReason(unitId, setupBlocked) {
  return {
    code: 'SETUP_BLOCKED',
    detail: { unitId, check_id: setupBlocked?.check_id ?? null, status: setupBlocked?.status ?? null },
  }
}

// Pure: which journal entry (if any) explains a unit's setup-block — the failing/blocked
// 'setup'-kind check checkJournal.mjs's isUnitBlockedBySetup only ever booleanizes.
// Truthiness-equivalent to isUnitBlockedBySetup(journal) (same `.some()` predicate,
// scanned over the SAME raw journal — not just the latest event per check_id, matching
// isUnitBlockedBySetup's own "once blocked, always blocked" semantics: a later PASS for
// the same check_id does not erase an earlier blocking entry). When several entries would
// trip the boolean, the MOST RECENT one (last in journal order) is reported — the latest
// evidence of why dispatch is still refused. Callers (eligibilityInputs.mjs's
// computeSetupBlockedUnits) do the journal I/O; this function is a pure derivation over
// already-read entries.
export function findBlockingSetupCheck(journal) {
  const list = Array.isArray(journal) ? journal : []
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const e = list[i]
    if (e.kind === 'setup' && (e.status === 'fail' || e.status === 'blocked')) return e
  }
  return null
}

function dependencyUnmetReason(dep, statusById) {
  return {
    code: 'DEPENDENCY_UNMET',
    detail: {
      from: dep.from,
      to: dep.to,
      type: dep.type,
      producerStatus: statusOf(statusById, dep.from) ?? null,
    },
  }
}

// Pure: the ONE eligibility gate serial, parallel, and matrix selection all share.
// Evaluated in a fixed precedence — TERMINAL_STATE > FILTERED_OUT > RETRY_EXHAUSTED >
// OBJECT_COMPONENT_NOT_READY > SETUP_BLOCKED > DEPENDENCY_UNMET — because a unit that has
// already reached a terminal status is not "blocked" at all (a done unit wins over every
// other simultaneously-true gate), and a scope filter should exclude a candidate before
// spending an attempt-budget or dependency check on it. The object-component gate (Task 5,
// checklist 2, fix A4) sits ABOVE SETUP_BLOCKED/DEPENDENCY_UNMET: it gates on external
// object-provisioning state, not on this unit's own setup/dependency graph, so it is
// resolved before either — an object-requirement-unmet unit is reported as such even when
// it ALSO happens to be setup-blocked or dependency-unmet, since the object gate is the
// more upstream reason dispatch would refuse it right now.
//
// `dependencyView` is the SAME per-unit shape scheduler.mjs's `isUnitEligible` already
// expects (`{ id, dependencies: [{from, to, type, ...}] }`) — callers project whichever
// gate applies (v2 typed dependencies, v1 `depends_on`-as-requires_pass, or a matrix
// chapter-gate folded into a synthetic single edge) into this one shape before calling.
// `setupBlocked` and `attemptCount` are already resolved for THIS scenario by the caller
// (they differ per-unit, unlike `statusById`/`events` which are run-wide). `setupBlocked`
// is falsy when the unit is not setup-blocked, or the `{ check_id, status }` of the
// blocking journal entry (findBlockingSetupCheck, above) when it is — SETUP_BLOCKED's
// detail names that check, not just the unit id (review finding #1 on Task 4).
// `requiresObjectComponents` (already source-resolved by the caller — objectRequirements.
// mjs's resolveRequirements) and `objectEntries` (an id/name -> manifest-entry lookup,
// objectRequirements.mjs's buildObjectEntryLookup) are both optional; either absent (or
// `requiresObjectComponents` empty) leaves the gate completely inert — the regression pin
// for every run that never declares a requirement.
export function evaluateUnitEligibility({
  scenario, dependencyView, statusById, events, setupBlocked, filters, maxSpawnAttempts, attemptCount,
  requiresObjectComponents, objectEntries,
}) {
  const status = statusOf(statusById, scenario.id)
  if (!isPendingOrError(status)) {
    return { eligible: false, reason: terminalStateReason(status) }
  }

  if (filters && filterByIds([scenario], filters).length === 0) {
    return { eligible: false, reason: filteredOutReason(filters) }
  }

  const attempts = attemptCount ?? 0
  if (Number.isFinite(maxSpawnAttempts) && attempts >= maxSpawnAttempts) {
    return { eligible: false, reason: retryExhaustedReason(attempts, maxSpawnAttempts) }
  }

  const unmetRequirement = findUnmetObjectRequirement(requiresObjectComponents, objectEntries)
  if (unmetRequirement) {
    return { eligible: false, reason: objectComponentNotReadyReason(unmetRequirement) }
  }

  if (setupBlocked) {
    return { eligible: false, reason: setupBlockedReason(scenario.id, setupBlocked) }
  }

  const unmet = findUnmetDependency(dependencyView, statusById, events)
  if (unmet) {
    return { eligible: false, reason: dependencyUnmetReason(unmet, statusById) }
  }

  return { eligible: true }
}

// Pure: ordered take-first-`limit`-eligible selection — the SAME window contract as
// scenario-execution/scenarioRunner.mjs's `selectUnblockedBatch` (stop once `limit`
// eligible candidates are collected; never evaluate past that point; candidates before
// the cutoff that failed `evaluate` are simply skipped, not treated as a stopping
// condition). `limit: 1` gives the serial contract — the first eligible candidate, in
// order. Every candidate actually evaluated before the cutoff is recorded: eligible ones
// land in `selected`, ineligible ones in `blocked` keyed by id with the reason
// `evaluate()` gave — a candidate past the cutoff is never evaluated and never appears in
// either collection.
export function selectEligibleUnits({ candidates, evaluate, limit }) {
  if (!Array.isArray(candidates)) {
    throw new Error(`selectEligibleUnits: candidates must be an array, got ${candidates === null ? 'null' : typeof candidates}`)
  }
  if (typeof evaluate !== 'function') {
    throw new Error(`selectEligibleUnits: evaluate must be a function, got ${typeof evaluate}`)
  }
  const n = Number.isFinite(limit) ? Math.floor(limit) : 1
  const selected = []
  const blocked = new Map()
  if (n < 1) return { selected, blocked }

  for (const candidate of candidates) {
    if (selected.length >= n) break
    const result = evaluate(candidate)
    if (result.eligible) {
      selected.push(candidate)
    } else {
      blocked.set(candidate.id, result.reason)
    }
  }
  return { selected, blocked }
}
