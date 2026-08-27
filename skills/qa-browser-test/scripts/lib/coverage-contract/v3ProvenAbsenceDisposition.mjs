import { readKnownAbsences } from '../run-context/knownAbsenceStore.mjs'
import { applyProvenAbsenceSelection } from '../scenario-execution/executionBatchSelection.mjs'
import { scenarioAttemptCounter } from './v3AttemptCounter.mjs'
import { ingestV3Results, syncV3TaskScenarios } from './v3ExecutionRuntime.mjs'

export async function applyV3ProvenAbsences({ runDir, task, runnable, runtime, events }) {
  const attemptCount = scenarioAttemptCounter(events)
  const disposition = await applyProvenAbsenceSelection({
    runDir, task, eligible: runnable, registry: await readKnownAbsences(runDir),
    laneCount: Math.max(1, runnable.length), generationFor: (id) => attemptCount(id) + 1,
  })
  if (disposition.synthetic.length === 0) {
    return { runtime, task: disposition.task, runnable: disposition.selected }
  }
  const ingested = await ingestV3Results(runDir, runtime)
  return {
    runtime: ingested,
    task: { ...disposition.task, scenarios: syncV3TaskScenarios(disposition.task.scenarios, ingested) },
    runnable: disposition.selected,
  }
}
