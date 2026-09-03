import { parseFixtureLine } from '../../../../../lib/fixture-capabilities.mjs'
import { coveringKeysForStep } from '../clarification/coveringJoin.mjs'
import { extractScenarioTraceability } from '../risk/riskTraceabilityContract.mjs'
import { semanticIdFor } from '../risk/semanticId.mjs'
import { assignDisposition } from './disposition.mjs'

const trimmed = (value) => String(value ?? '').trim()
const paired = (step) => trimmed(step?.action) !== '' && trimmed(step?.expected) !== ''

const copyTargets = (matrix) => (Array.isArray(matrix) ? matrix : []).map((row) => ({
  surface: trimmed(row?.surface),
  mode: trimmed(row?.mode),
}))

const copyIterates = (iterates) => (Array.isArray(iterates) ? iterates : [])
  .filter((entry) => trimmed(entry?.dimension) && Array.isArray(entry?.values))
  .map((entry) => ({
    dimension: trimmed(entry.dimension),
    values: entry.values.map(trimmed).filter((value) => value !== ''),
  }))

const copySteps = (steps, coverings) => (Array.isArray(steps) ? steps : [])
  .filter(paired)
  .map((step) => ({
    action: trimmed(step.action),
    expected: trimmed(step.expected),
    claim_keys: coveringKeysForStep(step, coverings),
  }))

export function fixtureRefsFrom(scenario) {
  const fromRaw = String(scenario?.rawText ?? '').split('\n')
    .map((line) => parseFixtureLine(line)?.name)
    .filter(Boolean)
  const fromRequires = (Array.isArray(scenario?.requires_capabilities) ? scenario.requires_capabilities : [])
    .map((row) => trimmed(row?.token))
    .filter((token) => token !== '')
  return [...new Set([...fromRaw, ...fromRequires])]
}

export function requirementFromScenario(scenario, { featureId, platformRoutes, escalations, coverings } = {}) {
  const targets = copyTargets(scenario?.matrix)
  const planRef = `qa_plan_final.md#${scenario.id}`
  const references = [planRef, ...extractScenarioTraceability(scenario).riskRefs]
  return {
    id: semanticIdFor('req', {
      feature_id: featureId,
      scenario_id: scenario.id,
      title: scenario.title,
    }),
    source: {
      scenario_id: scenario.id,
      title: scenario.title,
      references,
    },
    priority: scenario.priority,
    targets,
    iterates: copyIterates(scenario?.iterates),
    fixture_refs: fixtureRefsFrom(scenario),
    steps: copySteps(scenario?.steps, coverings),
    disposition: assignDisposition({
      scenario, targets, references, platformRoutes, escalations,
    }),
  }
}
