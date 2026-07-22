// Pure: the legal scenario *result* status enum and its resolver.
//
// The qa-scenario-executor emits exactly one of pass|fail|blocked in
// scenarios/<id>/result.json (see scenarioRunner.mjs result contract). 'degraded'
// is derived separately from meta.json (not from result.status), and 'skipped' is a
// planning state — neither is a legal result.status.
//
// Pass-bias guard: a missing or off-enum status must NEVER silently become 'pass'.
// It resolves to 'blocked' (the conservative "did not demonstrably pass" bucket),
// preserving the original invalid value in a reason string for the report/note field.

export const SCENARIO_RESULT_STATUSES = ['pass', 'fail', 'blocked']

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
