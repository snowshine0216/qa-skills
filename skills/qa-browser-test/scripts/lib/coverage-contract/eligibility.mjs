// Task 4 (fix A2, part 2) — ONE shared eligibility predicate for serial AND parallel
// scenario selection (runStage.mjs's runExecution). Before this module existed, parallel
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

function setupBlockedReason(unitId) {
  return { code: 'SETUP_BLOCKED', detail: { unitId } }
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
// SETUP_BLOCKED > DEPENDENCY_UNMET — because a unit that has already reached a terminal
// status is not "blocked" at all (a done unit wins over every other simultaneously-true
// gate), and a scope filter should exclude a candidate before spending an attempt-budget
// or dependency check on it.
//
// `dependencyView` is the SAME per-unit shape scheduler.mjs's `isUnitEligible` already
// expects (`{ id, dependencies: [{from, to, type, ...}] }`) — callers project whichever
// gate applies (v2 typed dependencies, v1 `depends_on`-as-requires_pass, or a matrix
// chapter-gate folded into a synthetic single edge) into this one shape before calling.
// `setupBlocked` and `attemptCount` are already resolved for THIS scenario by the caller
// (they differ per-unit, unlike `statusById`/`events` which are run-wide).
export function evaluateUnitEligibility({
  scenario, dependencyView, statusById, events, setupBlocked, filters, maxSpawnAttempts, attemptCount,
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

  if (setupBlocked) {
    return { eligible: false, reason: setupBlockedReason(scenario.id) }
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
