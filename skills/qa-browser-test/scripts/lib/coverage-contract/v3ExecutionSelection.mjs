import { selectV3WithFindings } from './v3ExecutionFindings.mjs'
import { filterUnitsByScopedAdmission } from '../execution-control/scopedAdmission.mjs'
import { applyV3ScopedAdmission } from '../execution-control/v3Recovery.mjs'
import { saveState } from '../run-context/workflowState.mjs'
import { applyV3ProvenAbsences } from './v3ProvenAbsenceDisposition.mjs'

export async function prepareV3ExecutionSelection({ state, opts, runtime, task, run, scenarios, events }) {
  const selected = selectV3WithFindings(scenarios, runtime, { ...opts, scenarioFilter: null }, events)
  const controlled = await applyV3ScopedAdmission({ runDir: opts.runDir, runnable: selected.runnable, state,
    stagedTask: task, stagedRun: run, filter: filterUnitsByScopedAdmission, save: saveState })
  if (controlled.pausedState) return { ...selected, pausedState: controlled.pausedState }
  if (!controlled.runnable.length) return { ...selected, runtime, task, runnable: [] }
  const disposition = await applyV3ProvenAbsences({ runDir: opts.runDir, task,
    runnable: controlled.runnable, runtime, events })
  return { ...selected, ...disposition }
}
