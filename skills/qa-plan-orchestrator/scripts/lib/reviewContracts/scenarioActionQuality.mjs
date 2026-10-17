import { projectedExecutableWordingView } from './projectedExecutableQuality.mjs'
import { executableDraftEntries, validateScenarioConsumerParity } from './scenarioConsumerParity.mjs'
import { executionScenariosFromPlan } from '../execution/executionPlanProjection.mjs'

const GENERIC_ACTIONS = new Set([
  'exercise the source-backed change on the named product surface with the applicable fixture and supported user',
  'perform the evidence-backed check',
  'exercise the change',
  'verify expected behavior',
])

const normalize = (value) => String(value ?? '')
  .trim()
  .replace(/[.!?]+$/g, '')
  .replace(/\s+/g, ' ')
  .toLowerCase()

function duplicateTitleFailures(entries) {
  const indexed = entries.reduce((result, entry, index) => {
    const title = normalize(entry.title)
    return { ...result, [title]: [...(result[title] ?? []), index + 1] }
  }, {})
  return Object.entries(indexed).flatMap(([title, ordinals]) => ordinals.length > 1
    ? [`DUPLICATE_SCENARIO_TITLE "${title}" ordinals ${ordinals.join(', ')}`]
    : [])
}

function genericActionFailures(planText) {
  return executionScenariosFromPlan(planText).flatMap((scenario, index) => scenario.steps.flatMap((step) => (
    GENERIC_ACTIONS.has(normalize(step.action))
      ? [`GENERIC_ACTION scenario "${scenario.title}" ordinal ${index + 1}: ${step.action}`]
      : []
  )))
}

export function validateScenarioActionQuality(planText, { strictSpineProof } = {}) {
  const wording = projectedExecutableWordingView(planText, strictSpineProof)
  const entries = executableDraftEntries(planText)
  const parity = validateScenarioConsumerParity(planText)
  const failures = [
    ...duplicateTitleFailures(entries),
    ...wording.failures,
    ...genericActionFailures(wording.content),
    ...parity.failures,
  ]
  return { ok: failures.length === 0, failures: [...new Set(failures)], warnings: [] }
}
