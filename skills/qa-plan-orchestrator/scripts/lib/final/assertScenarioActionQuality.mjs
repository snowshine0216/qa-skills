import { validateScenarioActionQuality } from '../reviewContracts/scenarioActionQuality.mjs'

export function assertScenarioActionQuality(planText) {
  const result = validateScenarioActionQuality(planText)
  if (result.ok) return result
  throw new Error(`PLAN_ACTION_QUALITY\n${result.failures.join('\n')}`)
}
