import { effectiveCheckStatus } from './checkResult.mjs'
// Pure: strict status-precedence aggregation over an immutable coverage-contract
// manifest's checks[] (Task 3) and their corresponding check_results[] (Task 6's
// deriveCheckResults, post-activation per Task 7). ADR 0024 decision 11 / plan D8/D11
// (Task 8) — no I/O, no mutation.
//
// Precedence is STRICT and evaluated in this order — the first bucket whose condition
// holds wins, regardless of how good the remaining checks look:
//   fail > blocked > partial > pass_with_parity > pass
//
// - fail: any check terminally failed, or is flaky (a follow-on classification of a
//   prior failure — spec: "never silently pass").
// - blocked: no fail, but a check reports blocked (shared setup/dependency block).
// - partial: a required UNSUPPORTED execution unit exists, checkResults omits a
//   manifest-declared check (an explicit operator scope filter — the caller trimmed
//   the results it is willing to score), an activated conditional/diagnostic check has
//   not yet reached pass, or coverage is simply incomplete (not every master/secondary-
//   required check is 'pass' yet).
// - pass_with_parity: EVERY master-depth check passed AND every secondary check that is
//   NOT purely 'conditional' (i.e. every canary, plus any operator-promoted
//   secondary_required check — see fixtureGroups.mjs's requiredCheckIds) also passed.
//   Conditional checks that never left their predeclared dormant 'conditional' state do
//   NOT count against this — they were never supposed to run.
// - pass: the SAME condition as pass_with_parity, but the qualified label always wins
//   whenever the manifest declares ANY secondary-depth coverage at all — secondary
//   coverage is parity-sampled by design (one representative canary, not full per-value
//   enumeration), so "exhaustive required browser coverage" can only be claimed
//   unqualified when there is no secondary coverage in play to begin with.
//
// A review waiver (Task 5's proceed-at-risk record, `{operator, timestamp, findings[],
// manifest_hash, review_hash}`) is a QUALIFICATION only — it flips `review_waived` to
// true without ever altering the status computed above; a waived run that is otherwise
// `fail` stays `fail`.

import { V3_UNIT_STATUSES } from './checkJournal.mjs'

const FAIL_STATUSES = new Set(['fail', 'flaky'])

function resultsById(checkResults) {
  return new Map((checkResults || []).map((r) => [r.check_id, r]))
}

function statusOf(byId, checkId) {
  return effectiveCheckStatus(byId.get(checkId)) ?? null
}

function isPass(byId, checkId) {
  return statusOf(byId, checkId) === 'pass'
}

// Pure: split manifest.checks into the three buckets the precedence logic needs.
// `requiredSecondary` = every secondary-depth check that is NOT status_kind
// 'conditional' — this is canaries plus any operator-promoted secondary_required check
// (fixtureGroups.mjs's requiredCheckIds), i.e. "required secondary canaries" as a group.
function partitionChecks(checks) {
  const master = checks.filter((c) => c.coverage_depth === 'master')
  const requiredSecondary = checks.filter((c) => c.coverage_depth === 'secondary' && c.status_kind !== 'conditional')
  const conditional = checks.filter((c) => c.status_kind === 'conditional')
  return { master, requiredSecondary, conditional }
}

function exhaustive(checks, byId) {
  return checks.every((c) => isPass(byId, c.check_id))
}

// Pure: a conditional check is "clean" if it is still exactly in its predeclared
// dormant 'conditional' state (never activated — fine, nothing was required of it) or
// it was activated and reached 'pass'. Anything else means it was activated but has not
// (yet) resolved to pass — an incomplete diagnostic, not a fresh failure (fail/blocked
// are handled earlier in the precedence chain before this ever runs).
function conditionalIsClean(conditional, byId) {
  return conditional.every((c) => {
    const status = statusOf(byId, c.check_id)
    return status === 'conditional' || status === 'pass'
  })
}

// Pure: true when checkResults omits an entry for a manifest-declared check. Under
// normal operation deriveCheckResults (Task 6) always emits one entry per manifest
// check — including a dormant 'conditional' default for un-journaled secondary checks
// — so a true omission only happens when the caller deliberately passed a scoped/
// filtered subset (an explicit operator filter), never as a side effect of "nothing ran
// yet".
function hasScopeGap(checks, byId) {
  return checks.some((c) => !byId.has(c.check_id))
}

function buildCounts(manifest, checkResults, byId) {
  const executionUnits = manifest?.execution_units || []
  const checks = manifest?.checks || []
  const { master, requiredSecondary, conditional } = partitionChecks(checks)
  const activatedConditional = conditional.filter((c) => statusOf(byId, c.check_id) !== 'conditional')
  const passCountOf = (set) => set.filter((c) => isPass(byId, c.check_id)).length
  const results = checkResults || []

  return {
    source_scenarios: manifest?.source_scenarios?.length ?? 0,
    browser_units: executionUnits.filter((u) => u.kind === 'browser').length,
    unsupported_units: executionUnits.filter((u) => u.kind === 'unsupported').length,
    checks_total: checks.length,
    master_checks: master.length,
    master_pass: passCountOf(master),
    parity_canaries: requiredSecondary.length,
    parity_canaries_pass: passCountOf(requiredSecondary),
    conditional_total: conditional.length,
    conditional_activated: activatedConditional.length,
    conditional_activated_pass: passCountOf(activatedConditional),
    fail: results.filter((r) => FAIL_STATUSES.has(effectiveCheckStatus(r))).length,
    blocked: results.filter((r) => effectiveCheckStatus(r) === 'blocked').length,
    pass: results.filter((r) => effectiveCheckStatus(r) === 'pass').length,
  }
}

function computeBaseStatus(manifest, checkResults, byId) {
  const checks = manifest?.checks || []
  const results = checkResults || []

  if (results.some((r) => FAIL_STATUSES.has(effectiveCheckStatus(r)))) return 'fail'
  if (results.some((r) => effectiveCheckStatus(r) === 'blocked')) return 'blocked'

  const executionUnits = manifest?.execution_units || []
  const hasUnsupported = executionUnits.some((u) => u.kind === 'unsupported')
  if (hasUnsupported) return 'partial'
  if (hasScopeGap(checks, byId)) return 'partial'

  const { master, requiredSecondary, conditional } = partitionChecks(checks)
  if (!conditionalIsClean(conditional, byId)) return 'partial'
  if (!exhaustive(master, byId) || !exhaustive(requiredSecondary, byId)) return 'partial'

  // Master + every required-secondary check passed, and every conditional check is
  // clean. requiredSecondary.length > 0 means the manifest declared parity-sampled
  // secondary coverage — the qualified label always wins in that topology, even at
  // 100% exhaustive coverage (pass_with_parity beats pass in the precedence list).
  return requiredSecondary.length > 0 ? 'pass_with_parity' : 'pass'
}

// Pure: aggregateStatus(manifest, checkResults, reviewWaiver = null)
//   -> { status, counts, review_waived }
export function aggregateStatus(manifest, checkResults, reviewWaiver = null) {
  const byId = resultsById(checkResults)
  return {
    status: computeBaseStatus(manifest, checkResults, byId),
    counts: buildCounts(manifest, checkResults, byId),
    review_waived: reviewWaiver != null,
  }
}

// ── Task 7 — coverage-contract v3 aggregation from the ONE unit journal ──────

// Pure: unit statuses = the view's initial map overlaid by the LAST journal
// event per unit. A journal event naming a unit the view does not own is a
// hard error (journal/view drift), never silently skipped.
export function deriveUnitStatuses(view, journal) {
  const statuses = new Map((view?.units ?? []).map((u) => [u.unit_id, u.initial_status]))
  for (const event of journal ?? []) {
    if (!statuses.has(event.unit_id)) {
      throw new Error(`deriveUnitStatuses: journal names unknown unit "${event.unit_id}" — the journal and view disagree`)
    }
    statuses.set(event.unit_id, event.status)
  }
  return statuses
}

// Exact completion semantics (plan-constraints "Status meanings are exact"):
// `conditional` (inactive canary), `deferred` (approved trim), `blocked`, and
// `unsupported` never prevent completion; outstanding `pending`/`running`
// work and required `manual_required` gates do.
const V3_COMPLETION_BLOCKERS = new Set(['pending', 'running', 'manual_required'])

// Pure: every tally derived from the one append-only journal + immutable view.
export function aggregateV3Run(view, journal) {
  const statuses = deriveUnitStatuses(view, journal)
  const counts = Object.fromEntries(V3_UNIT_STATUSES.map((s) => [s, 0]))
  for (const status of statuses.values()) counts[status] += 1
  return {
    statuses,
    counts,
    complete: [...statuses.values()].every((s) => !V3_COMPLETION_BLOCKERS.has(s)),
  }
}
