import { deriveStatusFromComponents } from '../object-provisioning/componentReadiness.mjs'
import { resolveInstanceRequirement } from './instanceRequirement.mjs'

// Task 5 (fix A2, part 3): the ONLY blocked reasons this stage ever persists to disk —
// a done unit is not blocked (TERMINAL_STATE), and a scope filter is request-level
// scoping, not run-level state (FILTERED_OUT must never leak into task.json/progress —
// the v0.15.47.2 scoped-resume fallback deliberately continues into a globally-runnable
// pending batch, and marking those units "blocked" would corrupt that fallback). Exported
// so a focused test can pin the exclusion by name without needing a live scenario that
// actually produces a FILTERED_OUT reason (runExecution's own `evaluate` never passes
// `filters` to evaluateUnitEligibility today — scenarioFilter narrows the candidate array
// itself, upstream of selection — so this allowlist is the only thing standing between a
// future filters-wiring change and a corrupted scoped-resume fallback).
//
// OBJECT_COMPONENT_NOT_READY (Task 5, checklist 2, fix A4) joins this set for the SAME
// reason DEPENDENCY_UNMET/SETUP_BLOCKED do: the blocking condition lives in state external
// to this unit (another unit's/object's component verification, same as a producer's pass
// status or a shared setup check) and can change between resumes — a component-scoped
// retry (C2.6) can flip the named component to 'ready' out of band, so this reason must
// re-open (isSchedulingBlocked below, and eligibilityInputs.mjs's
// hasReopenableBlockedUnit, which reads this same set) rather than stay permanently
// terminal, exactly like the other two.
export const SCHEDULING_BLOCK_CODES = new Set([
  'DEPENDENCY_UNMET', 'SETUP_BLOCKED', 'RETRY_EXHAUSTED', 'OBJECT_COMPONENT_NOT_READY',
])

// Pure: true when `scenario.status === 'blocked'` was written by THIS stage's own
// scheduling gate (a structured `{ code, detail }` status_reason carrying one of the
// three re-entrant codes above) rather than by a real dispatch outcome (a subagent's own
// result.json — see scenario-execution/scenarioStatus.mjs — whose status_reason, when
// present at all, is always a bare string). Distinguishing the two matters because a
// scheduling-blocked unit must re-open the moment its blocking condition clears, while a
// dispatch-blocked unit is genuinely terminal.
export function isSchedulingBlocked(scenario) {
  return scenario.status === 'blocked'
    && scenario.status_reason != null
    && typeof scenario.status_reason === 'object'
    && SCHEDULING_BLOCK_CODES.has(scenario.status_reason.code)
}

// Pure: the status `evaluateUnitEligibility` should see for scheduling purposes.
// Re-entry (controller resolution #4): a scheduling-blocked unit is NOT terminal — it
// reports back into 'pending' here so the very same eligibility check that blocked it
// last time re-runs against current conditions. A RETRY_EXHAUSTED unit reopens the same
// way, but attemptCount (sourced from events.jsonl, never from this status) still holds
// it at the cap, so it is re-evaluated and re-blocked with the identical reason rather
// than ever actually redispatching (controller resolution #5).
export function statusForScheduling(scenario) {
  return scenario.credit_status ?? (isSchedulingBlocked(scenario) ? 'pending' : scenario.status)
}

// Pure: is an objects-manifest entry ready, for the progress-header prerequisites table
// (Task 5, checklist 2, fix A4)? When the entry carries authoritative `components[]` (a
// non-empty array), the DERIVED status (componentReadiness.mjs's deriveStatusFromComponents
// — never the cached `entry.status`/`entry.created`) decides: 'created' is ready, anything
// else ('partial', 'failed') is not, regardless of what the advisory fields still claim.
// A legacy entry with no components array at all falls back to the pre-existing advisory
// check unchanged — the regression pin for every run that predates component-aware results.
export function isObjectEntryReady(entry) {
  if (Array.isArray(entry?.components) && entry.components.length > 0) {
    return deriveStatusFromComponents(entry.components) === 'created'
  }
  return entry?.status === 'created' || !!entry?.created
}

// ── Task 7 — typed-dependency scheduler wiring (ADR 0024 decisions 6-7, plan D6) ────
//
// Pure: project the frozen manifest's raw `dependencies[]` (Task 3, `{from, to, type}`)
// into the enriched per-unit view coverage-contract/scheduler.mjs's isUnitEligible
// expects — one dependency edge per producer targeting `unitId`, each carrying the
// fixture/env-build/contract fields scratchLifecycle.computeScratchFingerprint needs to
// recompute the SAME expected fingerprint an `artifact_ready` event was stamped with.
// `fixtureName` comes from the PRODUCER unit's own manifest checks (an authoring unit's
// checks all share its fixture binding) — never from the consumer's.
export function buildDependencyView(manifest, unitId) {
  const deps = (manifest.dependencies || []).filter((d) => d.to === unitId)
  const consumer = (manifest.execution_units || []).find((unit) => (unit.id ?? unit.unit_id) === unitId) ?? {}
  const consumerChecks = (manifest.checks || []).filter((check) => check.unit_id === unitId)
  const requirement = resolveInstanceRequirement({ ...consumer, checks: consumerChecks })
  const accountUsername = consumer.producer_account_username ?? null
  return {
    id: unitId,
    dependencies: deps.map((d) => ({
      ...d,
      fixtureName: (manifest.checks || []).find((c) => c.unit_id === d.from)?.fixture_name ?? null,
      envBuildIdentity: manifest.env_build_identity ?? null,
      contractVersion: manifest.coverage_contract_version ?? null,
      requirement,
      ...(accountUsername ? { accountUsername } : {}),
    })),
  }
}
