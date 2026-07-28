// skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the final_report stage driver, runFinalReport, plus its
// private helper maybeWriteDerivedRunUsage.
//
// runFinalReport has since been decomposed into the five collaborators imported
// below. This file is now the driver alone: it owns the guard ORDER and the
// order the prompt's inputs are gathered in, and nothing else. That order is
// pinned by test/run-reporting/finalReportStageOrdering.test.mjs rather than
// left implicit in the layout of a 154-line function.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { finishStageWithEvent } from '../run-context/workflowState.mjs'
import { readJson, writeJson } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { aggregateRunUsage } from './runUsageAggregator.mjs'
import { buildFindingsSectionForReport } from '../unit-commit/findingsSummary.mjs'
import { closeOnceIfNeeded } from '../browser-session/sharedSession.mjs'
import { collectScenarioTally } from './finalReportScenarios.mjs'
import { loadCoverageStatus } from './finalReportCoverage.mjs'
import { materializeFinalReportSnapshots } from './finalReportSnapshots.mjs'
import { buildFinalReportPromptInput } from './finalReportPromptInput.mjs'
import { countFinalReportSpawns, assertSpawnBudgetAvailable, dispatchFinalReportSpawn } from './finalReportDispatch.mjs'

async function maybeWriteDerivedRunUsage(runDir) {
  if (process.env.QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE === '1') return
  const { canonical } = await aggregateRunUsage({ runDir })
  await writeJson(join(runDir, 'run_usage.json'), canonical)
}

export async function runFinalReport(state, opts) {
  const { task, run } = state
  const stage = task.stages.final_report
  if (stage?.status === 'completed') {
    return await closeOnceIfNeeded(state, opts)
  }

  await maybeWriteDerivedRunUsage(opts.runDir)

  const reportPath = join(opts.runDir, 'final_report.md')

  // Resume: subagent already wrote final_report.md
  if (stage?.status === 'in_progress' && existsSync(reportPath)) {
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'final_report', { runDir: opts.runDir })
    return await closeOnceIfNeeded({ ...state, task: completedTask, run: completedRun }, opts)
  }

  // Read spawn events once — used for the retry guard here and the attempt number below.
  const frSpawnCount = countFinalReportSpawns(await readEvents(opts.runDir))
  assertSpawnBudgetAvailable(stage, frSpawnCount)

  // Read the frozen manifest once, up-front, so the scenario tally (fix A1) and the
  // coverage-status wiring (Task 10, Gap B) share the same value.
  const coverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  const tally = await collectScenarioTally({ runDir: opts.runDir, taskScenarios: task.scenarios || [], coverageManifest })

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runFinalReport: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const { readdir } = await import('node:fs/promises')
  const findingsSection = await buildFindingsSectionForReport(opts.runDir, await readdir(opts.runDir).catch(() => []))
  const coverage = await loadCoverageStatus({ runDir: opts.runDir, coverageManifest, scenarioResults: tally.scenarioResults })
  const snapshots = await materializeFinalReportSnapshots(opts.runDir)

  const { buildFinalReportPrompt } = await import('./finalReportBuilder.mjs')
  const prompt = buildFinalReportPrompt(buildFinalReportPromptInput({
    task, runDir: opts.runDir, reportPath, tally, snapshots, coverage, findingsSection, strategyTestRunDir,
    costReportAvailable: existsSync(join(strategyTestRunDir, 'cost_report.json')),
  }))
  return await dispatchFinalReportSpawn(state, opts, prompt, frSpawnCount + 1)
}
