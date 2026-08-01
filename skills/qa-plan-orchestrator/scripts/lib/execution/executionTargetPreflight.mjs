// Pure Phase-6 structural preflight. The classifier can bind dependencies,
// but it must not invent where a P0/P1 scenario executes.
const trimmed = (value) => String(value ?? '').trim()
const ROUTE_LINE_RE = /(?:^|\n)\s*[-*]?\s*Route:\s*(\S+)/i
const isP01 = (priority) => priority === 'P0' || priority === 'P1'

function hasDeclaredTarget(scenario) {
  const matrix = Array.isArray(scenario?.matrix) ? scenario.matrix : []
  if (matrix.some((row) => trimmed(row?.surface))) return true
  if (trimmed(scenario?.route)) return true
  return ROUTE_LINE_RE.test(String(scenario?.rawText ?? ''))
}

export function validateScenarioExecutionTargets(scenarios = []) {
  const failures = (Array.isArray(scenarios) ? scenarios : [])
    .filter((scenario) => isP01(scenario?.priority) && !hasDeclaredTarget(scenario))
    .map((scenario) => `${scenario.priority} scenario "${trimmed(scenario?.title)}" has neither an Applies-to coordinate nor an explicit Route declaration`)
  return { ok: failures.length === 0, failures }
}
