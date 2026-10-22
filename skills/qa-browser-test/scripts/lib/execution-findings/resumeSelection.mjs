import { reconstructExecutionHandoff } from './reconstruction.mjs'
import { readExecutionHandoff, findingsPauseUnit } from './resume.mjs'
import { filterByIds } from '../scenario-execution/scenarioRunner.mjs'
import { selectExecutionBatch } from '../scenario-execution/executionBatchSelection.mjs'

// The handoff is read and repaired before the existing eligibility selector runs.
// Findings add a persistence hold, never coverage credit or a new eligibility rule.
export async function selectResumableExecutionBatch(input) {
  const scope = input.scenarioFilter ? filterByIds(input.scenarios, input.scenarioFilter) : input.scenarios
  const handoff = await readExecutionHandoff({ runDir: input.runDir })
  if (!handoff.errors.length) await reconstructExecutionHandoff({ runDir: input.runDir, scenarios: scope })
  const scenarios = input.scenarios.filter((row) => !findingsPauseUnit(handoff, row.id))
  const batch = await selectExecutionBatch({ ...input, scenarios })
  return { ...batch, findings_paused: scenarios.length < input.scenarios.length }
}
