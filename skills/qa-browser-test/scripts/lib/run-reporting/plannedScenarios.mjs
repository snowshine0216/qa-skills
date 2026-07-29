// skills/qa-browser-test/scripts/lib/run-reporting/plannedScenarios.mjs
// The DENOMINATOR the final report measures results against.
//
// Its own module because finalReportScenarios.mjs needs it and finalReportBuilder.mjs used to
// own it — a dependency it could only satisfy with a lazy `await import()` inside
// collectScenarioTally, because a static import would have closed a cycle. That workaround is
// gone: both modules now import this one statically, in one direction.

import { materializeProjection } from '../coverage-contract/manifestReconcile.mjs'

// Pure: fix A1 (Task 2) — the set of planned scenarios the final report's
// Total/Pass/Fail/Blocked counts derive from. For a v1 run (no frozen manifest) this is
// exactly `taskScenarios`, unchanged. For a v2 run, `taskScenarios` is first materialized
// against the frozen manifest's browser execution units so a truncated or stale
// task.json projection can never undercount the report's denominator — every manifest
// browser unit is represented, seeded pending if it produced no result.
export function resolvePlannedScenarios({ manifest, taskScenarios = [] }) {
  if (!manifest) return taskScenarios
  return materializeProjection({ manifest, scenarios: taskScenarios }).scenarios
}
