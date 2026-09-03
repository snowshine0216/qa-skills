import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'
import { SURFACE_REGISTRY } from './registry.mjs'
import {
  AUTOMATION_REQUIREMENTS_VERSION, TOP_LEVEL_KEYS, exactKeyFailures, planSha256,
} from './schema.mjs'
import { requirementFailures } from './validateRequirement.mjs'

const trimmed = (value) => String(value ?? '').trim()
const scenarioKey = (id, title) => `${trimmed(id)}\0${trimmed(title)}`

function envelopeFailures(sidecar, options, fail) {
  exactKeyFailures(sidecar, TOP_LEVEL_KEYS, 'sidecar').forEach(fail)
  if (sidecar.version !== AUTOMATION_REQUIREMENTS_VERSION) {
    fail(`version must be ${AUTOMATION_REQUIREMENTS_VERSION}`)
  }
  if (trimmed(sidecar.feature_id) === '') fail('feature_id must be a non-empty string')
  if (options.featureId !== undefined && trimmed(sidecar.feature_id) !== trimmed(options.featureId)) {
    fail(`feature_id "${sidecar.feature_id}" does not match "${options.featureId}"`)
  }
  if (sidecar.plan_sha256 !== planSha256(options.planText)) {
    fail('plan_sha256 must be the sha-256 hex digest of the exact plan bytes')
  }
  if (!/^[0-9a-f]{64}$/.test(String(sidecar.clarification_sha256 || ''))) {
    fail('clarification_sha256 must be the sha-256 hex digest of the closure claims')
  }
  if (options.clarification_sha256 !== undefined
    && sidecar.clarification_sha256 !== options.clarification_sha256) {
    fail('clarification_sha256 must match the closure digest')
  }
}

function coverageFailures(requirements, planText, fail) {
  const executable = executionScenariosFromPlan(planText)
  const required = new Set(executable.map((scenario) => scenarioKey(scenario.id, scenario.title)))
  const seenIds = new Set()
  const seenScenarioIds = new Set()
  requirements.forEach((row, index) => {
    const id = trimmed(row?.id)
    if (id && seenIds.has(id)) fail(`requirements[${index}] duplicates id ${id}`)
    if (id) seenIds.add(id)
    const scenarioId = trimmed(row?.source?.scenario_id)
    if (scenarioId && seenScenarioIds.has(scenarioId)) {
      fail(`requirements[${index}] duplicates source scenario_id ${scenarioId}`)
    }
    if (scenarioId) seenScenarioIds.add(scenarioId)
    const key = scenarioKey(row?.source?.scenario_id, row?.source?.title)
    if (!required.has(key)) {
      fail(`requirements[${index}] source ${row?.source?.scenario_id} is not an executable scenario`)
    }
  })
  executable.forEach((scenario) => {
    const key = scenarioKey(scenario.id, scenario.title)
    const matched = requirements.some((row) => (
      scenarioKey(row?.source?.scenario_id, row?.source?.title) === key
    ))
    if (!matched) fail(`missing requirement for executable ${scenario.id} "${scenario.title}"`)
  })
}

export function validateAutomationRequirements(sidecar, options = {}) {
  if (sidecar === null || typeof sidecar !== 'object' || Array.isArray(sidecar)) {
    return { ok: false, failures: ['automation requirements must be an object'] }
  }
  const failures = []
  const fail = (message) => failures.push(message)
  envelopeFailures(sidecar, options, fail)
  if (!Array.isArray(sidecar.requirements)) {
    fail('requirements must be an array')
    return { ok: failures.length === 0, failures }
  }
  const registry = options.registry ?? SURFACE_REGISTRY
  sidecar.requirements.forEach((row, index) => {
    requirementFailures(row, index, { registry, platformRoutes: options.platformRoutes }).forEach(fail)
  })
  coverageFailures(sidecar.requirements, options.planText, fail)
  return { ok: failures.length === 0, failures }
}
