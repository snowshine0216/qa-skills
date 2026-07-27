// skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the final_report stage driver, runFinalReport, plus its
// private helper maybeWriteDerivedRunUsage.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { finishStageWithEvent, beginStageWithEvent, saveState } from '../run-context/workflowState.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
import { readJson, writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { appendSpawnEvent, readEvents } from '../unit-commit/eventsLogger.mjs'
import { aggregateRunUsage } from './runUsageAggregator.mjs'
import { scenarioContainerDir, unitResultPath, listUnitDirNames } from '../unit-commit/unitContainer.mjs'
import { materializeObjectsSnapshot } from '../object-provisioning/objectsRepository.mjs'
import { materializeProgressSnapshot } from '../progress-tracking/progressRepository.mjs'
import { resolveScenarioStatus } from '../scenario-execution/scenarioStatus.mjs'
import { isSchedulingBlocked } from '../coverage-contract/unitScheduling.mjs'
import { buildCoverageSummary, buildSetupStepsCounts } from '../run-context/showStatus.mjs'
import { MAX_SPAWN_ATTEMPTS } from '../pipeline/stageLimits.mjs'
import { spawnSignal } from '../pipeline/spawnSignal.mjs'
import { buildFindingsSectionForReport } from '../unit-commit/findingsSummary.mjs'
import { materializeReviewResultSnapshot } from '../review/reviewArtifacts.mjs'
import { closeOnceIfNeeded } from '../browser-session/sharedSession.mjs'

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

  // Read spawn events once — used for retry guard and attempt numbering below.
  const frSpawnCount = (await readEvents(opts.runDir))
    .filter(e => e.kind === 'spawn' && e.stage === 'final_report').length

  // Retry guard
  if (stage?.status === 'in_progress' && frSpawnCount >= MAX_SPAWN_ATTEMPTS) {
    throw new Error(`final_report stage failed after ${frSpawnCount} spawn attempts. Missing: final_report.md`)
  }

  // Build prompt + manifest
  const { buildFinalReportPrompt, buildFinalReportManifest, resolvePlannedScenarios } = await import('../run-reporting/finalReportBuilder.mjs')
  const scenarioResults = []
  const { readdir } = await import('node:fs/promises')
  const entries = await readdir(opts.runDir).catch(() => [])
  // Per-unit rework: results live under scenarios/<id>/result.json.
  const scenarioDirs = await listUnitDirNames(opts.runDir)
  for (const id of scenarioDirs.sort()) {
    const r = await readJson(unitResultPath(scenarioContainerDir(opts.runDir, id)), null)
    if (r) scenarioResults.push(r)
  }
  // D3: the Total must reflect ALL planned scenarios — not just those with a result.json.
  // A scenario that never completed (executor crash, MAX_SPAWN_ATTEMPTS exhausted, or a
  // dependent stranded by a failed dependency) would otherwise vanish from Total entirely,
  // making a partially-broken run look clean. Synthesize a blocked entry for each planned
  // scenario that produced no result, with an explicit reason surfaced in the report.
  //
  // Fix A1 (Task 2): for a v2 run, `plannedScenarios` is resolved against the frozen
  // manifest (resolvePlannedScenarios) rather than read verbatim off task.scenarios — a
  // truncated/stale task.json projection must never undercount the report's denominator.
  // v1 (no manifest on disk) is byte-identical: resolvePlannedScenarios(null, ...) returns
  // task.scenarios unchanged. Read once, up-front, so both this and the coverage-status
  // wiring below (Task 10, Gap B) share the same value.
  const coverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  const resultIds = new Set(scenarioResults.map(r => r.scenario_id))
  const plannedScenarios = resolvePlannedScenarios({ manifest: coverageManifest, taskScenarios: task.scenarios || [] })
  // Fix A2 (Task 5): a unit the execution stage itself already persisted 'blocked' for,
  // with a structured (machine-readable) status_reason, renders that reason verbatim
  // instead of the generic synthesis below — units with a genuinely absent result and no
  // persisted reason keep today's "no result.json produced" synthesis unchanged.
  const missingResultScenarios = plannedScenarios
    .filter(s => !resultIds.has(s.id))
    .map(s => (isSchedulingBlocked(s)
      ? {
          scenario_id: s.id,
          status: 'blocked',
          status_reason: s.status_reason,
          steps_pass: 0,
          steps_total: s.steps_total ?? 0,
          observations: [`Scenario blocked before dispatch: ${JSON.stringify(s.status_reason)}`],
        }
      : {
          scenario_id: s.id,
          status: 'blocked',
          status_reason: 'no result.json produced',
          steps_pass: 0,
          steps_total: s.steps_total ?? 0,
          observations: ['Scenario produced no result.json (executor crash, retry-cap exhausted, or stranded dependency) — counted as blocked.'],
        }))
  const allScenarioResults = [...scenarioResults, ...missingResultScenarios]
  // D3: coerce a missing / off-enum status to 'blocked' (never silently 'pass').
  const counts = allScenarioResults.reduce((acc, r) => {
    const { status } = resolveScenarioStatus(r.status)
    acc[status] = (acc[status] || 0) + 1
    return acc
  }, { pass: 0, fail: 0, blocked: 0 })

  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runFinalReport: run.strategy_test_run_dir is missing — Stage 1 must complete first')
  const findingsSection = await buildFindingsSectionForReport(opts.runDir, entries)

  // Task 10 (Gap B): wire the run's three-level coverage summary (Task 8) + flattened
  // check_results (Task 6) into the final report prompt. Mirrors showStatus.mjs's
  // loadCoverageSummary composition of the SAME exported pure helpers, reusing
  // scenarioResults already read above (each v2 result.json already carries its own
  // check_results[] — atomicUnitCommit.mjs's extendResultWithChecks) instead of
  // re-reading every result.json a second time. Stays null/[] for a v1 run (no
  // coverage_execution_manifest.json) so buildFinalReportPrompt's v1 rendering is
  // byte-identical to before this wiring.
  let coverageStatus = null
  let checkResults = []
  if (coverageManifest) {
    checkResults = scenarioResults.flatMap((r) => r.check_results || [])
    const reviewWaiver = await readJson(join(opts.runDir, 'review_waiver.json'), null)
    const progressForCoverageText = await readProgressTextOrNull(opts.runDir)
    const setupSteps = progressForCoverageText !== null
      ? buildSetupStepsCounts(parseTestProgress(progressForCoverageText).scenarios)
      : null
    coverageStatus = buildCoverageSummary({ manifest: coverageManifest, checkResults, setupSteps, reviewWaiver })
  }

  // Immutable content-addressed snapshots for the summarizer prompt (Task 5) — never
  // the mutable root artifact names. Best-effort: any of the three may legitimately be
  // absent (e.g. a v1 run with no objects to create) and buildFinalReportPrompt
  // degrades to an explicit unavailability note rather than crashing final_report.
  const [progressSnapshot, objectsSnapshot, reviewSnapshot] = await Promise.all([
    materializeProgressSnapshot(opts.runDir).catch(() => null),
    materializeObjectsSnapshot(opts.runDir).catch(() => null),
    materializeReviewResultSnapshot(opts.runDir).catch(() => null),
  ])

  const prompt = buildFinalReportPrompt({
    runId: task.run_id,
    runDir: opts.runDir,
    // D3: total counts every planned scenario, including those with no result.json.
    summary: { total: allScenarioResults.length, ...counts },
    progressSnapshotPath: progressSnapshot?.path ?? null,
    objectsSnapshotPath: objectsSnapshot?.path ?? null,
    reviewSnapshotPath: reviewSnapshot?.path ?? null,
    scenarioResults: allScenarioResults,
    outputFile: reportPath,
    strategyTestRunDir,
    costReportAvailable: existsSync(join(strategyTestRunDir, 'cost_report.json')),
    findingsSection,
    coverageStatus,
    checkResults,
    // Phase 2a: gates the execution stage recorded as waived. Read back from the metrics
    // artifact (the authoritative record of what was ACTUALLY waived) rather than the raw
    // waiver file, so a waiver for a gate that never violated is not reported as one.
    gateWaivers: (await readJson(join(opts.runDir, 'coverage_v3_metrics.json'), null))?.gate_waivers ?? [],
    // Phase 1c: a skipped knowledge_save means nothing durable was captured. Surface it.
    knowledgeSaveSkipped: task.stages.knowledge_save?.status === 'skipped'
      ? (task.stages.knowledge_save.skipped_reason ?? 'knowledge_save was skipped')
      : null,
  })
  const manifest = buildFinalReportManifest(opts.runDir, prompt)
  const manifestPath = join(opts.runDir, 'spawn_manifest_final_report.json')
  await writeJson(manifestPath, manifest)

  const { task: updatedTask, run: updatedRun } = await beginStageWithEvent(task, run, 'final_report', { runDir: opts.runDir })
  await appendSpawnEvent(opts.runDir, {
    stage: 'final_report', subagent: 'qa-run-summarizer',
    attempt: frSpawnCount + 1,
    manifest_path: manifestPath, timestamp: nowIso(),
  })
  await saveState({ ...state, task: updatedTask, run: updatedRun })
  throw spawnSignal(manifestPath)
}
