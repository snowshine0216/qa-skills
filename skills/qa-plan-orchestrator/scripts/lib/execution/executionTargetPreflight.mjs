// Pure Phase-6 structural preflight. The classifier can bind dependencies,
// but it must not invent where a P0/P1 scenario executes.
import { EXECUTION_ROUTES } from './fixtureFeasibilityContract.mjs'
import { routeForSurface } from './executionRouteInference.mjs'
import { PLATFORM_ROUTES } from './platformRoutes.mjs'

const trimmed = (value) => String(value ?? '').trim()
const ROUTE_LINE_RE = /(?:^|\n)\s*[-*]?\s*Route:\s*(\S+)/i
const isP01 = (priority) => priority === 'P0' || priority === 'P1'

function declaredRoute(scenario) {
  const direct = trimmed(scenario?.route)
  if (direct) return direct
  return String(scenario?.rawText ?? '').match(ROUTE_LINE_RE)?.[1] || ''
}

function hasDeclaredTarget(scenario) {
  const matrix = Array.isArray(scenario?.matrix) ? scenario.matrix : []
  if (matrix.some((row) => trimmed(row?.surface))) return true
  if (trimmed(scenario?.route)) return true
  return ROUTE_LINE_RE.test(String(scenario?.rawText ?? ''))
}

function routeFailures(scenario) {
  const route = declaredRoute(scenario)
  if (!route) return []
  const label = `${scenario.priority} scenario "${trimmed(scenario?.title)}"`
  if (!EXECUTION_ROUTES.includes(route)) {
    return [`${label} declares unsupported Route "${route}"`]
  }
  const surface = trimmed((Array.isArray(scenario?.matrix) ? scenario.matrix : [])[0]?.surface)
  const expected = surface ? routeForSurface(surface, PLATFORM_ROUTES) : null
  return expected && expected !== route
    ? [`${label} declares Route "${route}" but master surface "${surface}" requires "${expected}"`]
    : []
}

export function validateScenarioExecutionTargets(scenarios = []) {
  const failures = (Array.isArray(scenarios) ? scenarios : []).flatMap((scenario) => {
    if (!isP01(scenario?.priority)) return []
    if (!hasDeclaredTarget(scenario)) {
      return [`${scenario.priority} scenario "${trimmed(scenario?.title)}" has neither an Applies-to coordinate nor an explicit Route declaration`]
    }
    return routeFailures(scenario)
  })
  return { ok: failures.length === 0, failures }
}
