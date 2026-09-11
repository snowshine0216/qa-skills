// Close the aggregate-cost stage, then project cost_report.json from the closed ledger.
import { join } from 'node:path'
import { runStrategyTestCostCli } from './costRecordingCli.mjs'
import { appendClosedStage, writeRunState } from './runStateStore.mjs'

const SILENT = { write() {} }
export const STAGE_AGGREGATE = 'aggregate cost report'

async function startStage(runDir, now) {
  await runStrategyTestCostCli(
    ['start', runDir, STAGE_AGGREGATE],
    { stdout: SILENT, stderr: SILENT, now },
  )
}

async function endStage(runDir, now) {
  await runStrategyTestCostCli(
    ['end', runDir, STAGE_AGGREGATE],
    { stdout: SILENT, stderr: SILENT, now },
  )
}

async function closeAggregateStage(runDir, state, now) {
  if (state.finalize_checkpoint.closed_stages.includes(STAGE_AGGREGATE)) return state
  await startStage(runDir, now)
  await endStage(runDir, now)
  const next = appendClosedStage(state, STAGE_AGGREGATE)
  await writeRunState(runDir, next)
  return next
}

export async function closeThenProjectCostReport({ runDir, state, now }) {
  const closed = await closeAggregateStage(runDir, state, now)
  const exit = await runStrategyTestCostCli(
    ['aggregate', runDir, '--run-usage', join(runDir, 'run_usage.json')],
    { stdout: SILENT, stderr: SILENT, now },
  )
  return { exit, state: closed }
}
