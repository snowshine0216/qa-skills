import { parsePlannedTechnicalChecks, stripPlannedTechnicalBlock } from '../spineEvidence/spineSupportingPlan.mjs'
import { same } from '../spineEvidence/spineProjectionSchema.mjs'
import { proveProjectionCoverage } from '../spineEvidence/spineProjectionPlanProof.mjs'
import { stripProjectionAnnotations } from '../spineEvidence/spineProjectionProof.mjs'
import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
// Pure: API-route on a spine value is evidence origin, not a skip for a client
// journey. When routes include `api` and authoring_surfaces include a client
// host, an in-scope client journey must prove the value. Automation suggestion
// tables are not scenarios; Out of Scope that names the value, justified spine
// dispositions, and collapsed values skip.
import { parseQaPlan } from '../../../../qa-browser-test/scripts/lib/test-plan/parseQaPlan.mjs'
import { scenarioProvesValue, SPINE_DISPOSITION_KEYS } from './spineCoverageValidator.mjs'
import { spineValueString } from './spineValueNormalizers.mjs'

const CLIENT_HOSTS = new Set(['Library', 'Workstation', 'Webstation', 'BIWeb'])

function asList(value) {
  return Array.isArray(value) ? value : []
}

function clientHostOf(surface) {
  const host = String(surface ?? '').split('-')[0]
  return CLIENT_HOSTS.has(host) ? host : null
}

function clientHostsOn(entry) {
  return asList(entry?.feasibility?.authoring_surfaces).filter((host) => CLIENT_HOSTS.has(host))
}

function needsClientJourney(entry) {
  if (entry?.role === 'collapsed') return false
  if (!asList(entry?.feasibility?.routes).includes('api')) return false
  return clientHostsOn(entry).length > 0
}

function isOutOfScope(scenario) {
  return /out of scope/i.test(String(scenario?.category ?? ''))
}

function scenarioOnHosts(scenario, hosts) {
  const allowed = new Set(hosts)
  return asList(scenario?.matrix).some((row) => {
    const host = clientHostOf(row.surface)
    return host !== null && allowed.has(host)
  })
}

function justifiedIds(spine) {
  const ids = new Set()
  for (const key of SPINE_DISPOSITION_KEYS) {
    for (const row of asList(spine[key])) {
      if (row.reason) ids.add(row.id)
    }
  }
  return ids
}

function uncoveredMessage(dimensionId, value, hosts) {
  return `api-evidenced client kind uncovered: ${dimensionId}=${value} (authoring_surfaces include ${hosts.join(', ')}; routes include api; no in-scope client journey)`
}

function oosNamesValue(scenarios, dimensionId, value) {
  return scenarios.filter(isOutOfScope).some((scenario) => scenarioProvesValue(scenario, dimensionId, value))
}

function inScopeClientProof(scenarios, dimensionId, value, hosts) {
  return scenarios
    .filter((scenario) => !isOutOfScope(scenario))
    .some((scenario) => scenarioOnHosts(scenario, hosts) && scenarioProvesValue(scenario, dimensionId, value))
}

function gapsForEntry(dimensionId, entry, scenarios, disposed) {
  if (!needsClientJourney(entry)) return []
  const value = spineValueString(entry)
  if (disposed.has(`${dimensionId}:${value}`)) return []
  if (oosNamesValue(scenarios, dimensionId, value)) return []
  const hosts = clientHostsOn(entry)
  if (inScopeClientProof(scenarios, dimensionId, value, hosts)) return []
  return [uncoveredMessage(dimensionId, value, hosts)]
}

export function apiEvidenceClientJourneyFailures(spine, scenarios, { projection, mapping, technicalPlan } = {}) {
  if (projection && projection.mode !== 'legacy') return proveProjectionCoverage({ projection, scenarios, mapping, technicalPlan }).failures
  const all = asList(scenarios)
  const disposed = justifiedIds(spine || {})
  return asList(spine?.dimensions).flatMap((dimension) => (
    asList(dimension.values).flatMap((entry) => gapsForEntry(dimension.id, entry, all, disposed))
  ))
}

export function apiEvidenceClientJourneyGaps(planText, spine, options = {}) {
  if (options.projection && options.projection.mode !== 'legacy') {
    const current = parsePlannedTechnicalChecks(planText)
    if (options.technicalPlan && !same(current, options.technicalPlan)) return ['technicalPlan differs from current raw plan']
    return apiEvidenceClientJourneyFailures(spine, executionScenariosFromPlan(stripProjectionAnnotations(stripPlannedTechnicalBlock(planText))), { ...options, technicalPlan: current })
  }
  return apiEvidenceClientJourneyFailures(spine, parseQaPlan(String(planText ?? '')).scenarios)
}
