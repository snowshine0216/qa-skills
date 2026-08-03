// Pure: the legal scenario *result* status enum and its resolver.
//
// The qa-scenario-executor emits exactly one of pass|fail|blocked|unsupported in
// scenarios/<id>/result.json (see scenarioRunner.mjs result contract). 'degraded'
// is derived separately from meta.json (not from result.status), and 'skipped' is a
// planning state — neither is a legal result.status.
//
// 'unsupported' (#469) means "no retry of this unit can ever succeed here": the ONE
// thing it needs does not exist on this host/environment/inventory — a missing persona,
// a missing second server build, no mobile client. It is already terminal and already
// non-completion-blocking in the journal vocabulary (checkJournal.mjs's
// V3_UNIT_STATUSES / statusAggregate.mjs's V3_COMPLETION_BLOCKERS); before this it was
// simply unreachable, because no result.json could name it. The status answers "can a
// retry ever help"; the sibling `failure_kind` answers "what else must stop"; the cause
// in English belongs in `evidence.observed`.
//
// 'deferred' is deliberately NOT here. It is an approved TRIM — an operator decision
// recorded through a run.sh verb — and admitting it would let a subagent trim its own
// assigned work, which is exactly what the pass-bias guard below exists to prevent.
//
// Pass-bias guard: a missing or off-enum status must NEVER silently become 'pass'.
// It resolves to 'blocked' (the conservative "did not demonstrably pass" bucket),
// preserving the original invalid value in a reason string for the report/note field.

import {
  analyzeSubscriptionNavigation,
  isLibrarySubscriptionNavigationScenario,
  SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION,
} from './librarySubscriptionNavigation.mjs'

export const SCENARIO_RESULT_STATUSES = ['pass', 'fail', 'blocked', 'unsupported']

export function isValidScenarioStatus(status) {
  return SCENARIO_RESULT_STATUSES.includes(status)
}

// Resolve a raw result.status into { status, reason }.
//   - legal value            → { status: <value>, reason: null }
//   - missing (null/''/undef) → { status: 'blocked', reason: 'missing status' }
//   - off-enum (e.g. 'error') → { status: 'blocked', reason: 'invalid status "error"' }
export function resolveScenarioStatus(raw) {
  if (isValidScenarioStatus(raw)) return { status: raw, reason: null }
  const reason = raw == null || raw === ''
    ? 'missing status'
    : `invalid status "${raw}"`
  return { status: 'blocked', reason }
}

// Pure: a later, complete subscription-list navigation oracle supersedes an earlier
// hidden-control diagnostic. The evidence arrays and diagnostic errors remain byte-for-byte;
// only fields whose meaning the terminal observation changes are normalized.
export function normalizeScenarioResultStatus(result, dispatchedScenario, opts = {}) {
  if (!isLibrarySubscriptionNavigationScenario(dispatchedScenario)) return result
  const dispatchedVersion = dispatchedScenario?.subscription_navigation_contract_version
  if (dispatchedVersion !== SUBSCRIPTION_NAVIGATION_CONTRACT_VERSION) return result
  if (result?.subscription_navigation?.contract_version !== dispatchedVersion) {
    return { ...result, status: 'blocked' }
  }
  const analysis = analyzeSubscriptionNavigation(result, opts)
  if (!analysis.valid || analysis.status !== 'pass') {
    return { ...result, status: 'blocked' }
  }
  const { status_reason: _ignored, ...withoutStaleReason } = result
  return {
    ...withoutStaleReason,
    status: 'pass',
    failure_kind: null,
  }
}
