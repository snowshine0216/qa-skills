import { applyObservableEscalations } from '../execution/executionObservableProjection.mjs'
import { platformOf, routeForSurface } from '../execution/executionRouteInference.mjs'

const trimmed = (value) => String(value ?? '').trim()
const ROUTE_LINE_RE = /(?:^|\n)\s*[-*]?\s*Route:\s*(\S+)/i

export function declaredRoute(scenario) {
  const direct = trimmed(scenario?.route)
  if (direct) return direct
  return trimmed((String(scenario?.rawText ?? '').match(ROUTE_LINE_RE) ?? [])[1])
}

function inferredRoute(targets, platformRoutes) {
  const rows = Array.isArray(targets) ? targets : []
  const library = rows.find((target) => platformOf(target?.surface) === 'Library')
  if (library) return routeForSurface(library.surface, platformRoutes) || ''
  return rows.map((target) => routeForSurface(target?.surface, platformRoutes)).find(Boolean) || ''
}

export function resolvedRoute(scenario, targets, platformRoutes) {
  return declaredRoute(scenario) || inferredRoute(targets, platformRoutes)
}

const isLibraryTarget = (target) => platformOf(target?.surface) === 'Library'

const withEvidence = (kind, references, extra) => ({
  kind,
  evidence: [...references, extra].filter((item) => trimmed(item) !== ''),
})

export function assignDisposition({ scenario, targets, references, platformRoutes, escalations }) {
  const refs = Array.isArray(references) ? references : []
  const declared = declaredRoute(scenario)
  const route = resolvedRoute(scenario, targets, platformRoutes)
  const escalated = applyObservableEscalations([scenario], escalations ?? {})[0]
  if ((Array.isArray(targets) ? targets : []).some(isLibraryTarget) && route === 'browser') {
    return { kind: 'e2e_candidate', evidence: [...refs] }
  }
  if (declared === 'api') return withEvidence('lower_level', refs, `route ${declared}`)
  if (declared === 'manual' || trimmed(escalated?.route) === 'manual') {
    return withEvidence('manual', refs, `route ${declared || 'manual'}`)
  }
  const surface = trimmed((Array.isArray(targets) ? targets : [])[0]?.surface)
  return withEvidence('lower_level', refs, `surface ${surface} route ${route || declared || 'undeclared'}`)
}
