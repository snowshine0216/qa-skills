// skills/qa-browser-test/scripts/lib/run-reporting/finalReportStage.mjs
// Slice 6 (Task 11) of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: the final_report stage driver, runFinalReport. Derived
// usage snapshots live in derivedRunUsage.mjs and are rewritten after resume.
//
// runFinalReport has since been decomposed into the five collaborators imported
// below. This file is now the driver alone: it owns the guard ORDER and the
// order the prompt's inputs are gathered in, and nothing else. That order is
// pinned by test/run-reporting/finalReportStageOrdering.test.mjs rather than
// left implicit in the layout of a 154-line function.

import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { finishStageWithEvent } from '../run-context/workflowState.mjs'
import { stageAttemptFor } from '../run-context/continuationState.mjs'
import { readJson } from '../../../../../lib/json-io.mjs'
import { readEvents } from '../unit-commit/eventsLogger.mjs'
import { maybeWriteDerivedRunUsage } from './derivedRunUsage.mjs'
import { formatFindingsSummary } from '../unit-commit/findingsSummary.mjs'
import { writeFindingsSummaryArtifact } from './findingsSummaryArtifact.mjs'
import { closeOnceIfNeeded } from '../browser-session/sharedSession.mjs'
import { closeReportedRun } from './finalReportClose.mjs'
import { collectScenarioTally } from './finalReportScenarios.mjs'
import { loadCoverageStatus } from './finalReportCoverage.mjs'
import { collectReportEnrichment } from './reportEnrichment.mjs'
import { buildFinalReportPromptInput } from './finalReportPromptInput.mjs'
import { countFinalReportSpawns, assertSpawnBudgetAvailable, dispatchFinalReportSpawn } from './finalReportDispatch.mjs'
import { recordObservedOutputs } from '../trace/observedIo.mjs'
import { runCandidateTriage } from '../defect-detection/candidateTriageRun.mjs'
import { C3_LIFETIME_ALLOWLIST } from '../defect-detection/lifetimeAllowlist.mjs'
import { resolveStageAttempt } from '../trace/stageAttempt.mjs'
import { assertV3ManifestIntegrity } from '../coverage-contract/v3ManifestIntegrity.mjs'

// THE C3 DETECTION CHAIN'S ONE PRODUCTION CALL SITE.
//
// `dedupeSignals` / `applyAllowlist` / `classifyIntermittency` were implemented, tested,
// and imported by nothing but a benchmark, so every executor observation of a runtime
// console/network error stopped at the result file. This reads those observations back,
// runs them through that chain, and writes `product_defects.jsonl` — the store Stage 9's
// triage pass already reads and which nothing had ever written.
//
// Stage 8 rather than Stage 9 because the C3 block PROMISES the executor "dedup happens
// only at Stage 8/9 triage", and Stage 9 is opt-in (`QA_BROWSER_AUTO_FILE_ISSUES`): a run
// that never reaches it would leave the promise unkept and the candidates unread. Placed
// beside maybeWriteDerivedRunUsage, in the same band — after the completed short-circuit
// (a post-completion CLI invocation must not rewrite a finished run's store) and before
// the resume one (a resumed stage must still derive it).
//
// The summary is always written so malformed candidates and unreadable results remain
// visible. The defect store is observed only when it exists.
async function triageC3Candidates(runDir) {
  const summary = await runCandidateTriage({ runDir, allowlist: C3_LIFETIME_ALLOWLIST })
  await recordObservedOutputs(runDir, {
    stage: 'final_report',
    attempt: await resolveStageAttempt(runDir, 'final_report'),
    paths: [summary.reportPath, ...(summary.written ? [summary.path] : [])],
  })
}

// The run-level reporting artifacts, observed on the resume that finds them.
//
// `final_report.md` is summarizer-written. `cost_report.json`/`.md` and
// `run_usage.json` are Node snapshots from this stage, observed on resume.
async function recordReportArtifacts(runDir) {
  await recordObservedOutputs(runDir, {
    stage: 'final_report',
    attempt: await resolveStageAttempt(runDir, 'final_report'),
    paths: [
      join(runDir, 'cost_report.json'),
      join(runDir, 'cost_report.md'),
      join(runDir, 'run_usage.json'),
      join(runDir, 'findings_summary.json'),
    ],
  })
}

async function writeReconciledFindingsSummary(runDir) {
  const summary = await writeFindingsSummaryArtifact(runDir)
  if (summary?.reconciliation_status !== 'reconciled') {
    const error = new Error(`final_report findings reconciliation failed: ${summary?.reconciliation_status ?? 'missing'}`)
    error.code = 'FINDINGS_RECONCILIATION_FAILED'
    throw error
  }
  return summary
}

function assertCoverageManifestIntegrity(task, manifest) {
  const taskRequiresV3 = (task?.scenarios ?? []).some((scenario) => scenario?.v3?.campaign_id)
  if (taskRequiresV3 && manifest?.coverage_contract_version !== 3) {
    const error = new Error('coverage-contract v3 manifest integrity failed: task projection requires an intact v3 manifest')
    error.code = 'V3_MANIFEST_INTEGRITY_MISMATCH'
    throw error
  }
  if (manifest?.coverage_contract_version === 3) assertV3ManifestIntegrity(manifest)
}

export async function runFinalReport(state, opts) {
  const { task, run } = state
  const stage = task.stages.final_report
  if (stage?.status === 'completed') {
    return await closeOnceIfNeeded(state, opts)
  }

  await maybeWriteDerivedRunUsage(opts.runDir)
  await triageC3Candidates(opts.runDir)

  const reportPath = join(opts.runDir, 'final_report.md')
  const coverageManifest = await readJson(join(opts.runDir, 'coverage_execution_manifest.json'), null)
  assertCoverageManifestIntegrity(task, coverageManifest)
  const strategyTestRunDir = run.strategy_test_run_dir
  if (!strategyTestRunDir) throw new Error('runFinalReport: run.strategy_test_run_dir is missing — Stage 1 must complete first')

  // Resume: subagent already wrote final_report.md
  if (stage?.status === 'in_progress' && existsSync(reportPath)) {
    await writeReconciledFindingsSummary(opts.runDir)
    await recordReportArtifacts(opts.runDir)
    const { task: completedTask, run: completedRun } = await finishStageWithEvent(task, run, 'final_report', {
      runDir: opts.runDir, attempt: stageAttemptFor(task, 'final_report'),
    })
    return await closeReportedRun({ ...state, task: completedTask, run: completedRun }, opts)
  }

  // Read spawn events once — used for the retry guard here and the attempt number below.
  const frSpawnCount = countFinalReportSpawns(await readEvents(opts.runDir), {
    since: task.continuation?.opened_at,
  })
  assertSpawnBudgetAvailable(stage, frSpawnCount)

  // Read the frozen manifest once, up-front, so the scenario tally (fix A1) and the
  // coverage-status wiring (Task 10, Gap B) share the same value.
  const tally = await collectScenarioTally({ runDir: opts.runDir, taskScenarios: task.scenarios || [], coverageManifest })

  const findingsSummary = await writeReconciledFindingsSummary(opts.runDir)
  const findingsSection = formatFindingsSummary(findingsSummary)
  const coverage = await loadCoverageStatus({ runDir: opts.runDir, coverageManifest, scenarioResults: tally.scenarioResults })
  const enrichment = await collectReportEnrichment({ runDir: opts.runDir, coverageManifest, tally })

  const { buildFinalReportPrompt } = await import('./finalReportBuilder.mjs')
  const prompt = buildFinalReportPrompt(buildFinalReportPromptInput({
    task, runDir: opts.runDir, reportPath, tally, snapshots: enrichment.snapshots, testObjectsTable: enrichment.testObjectsTable, coverage, findingsSection, strategyTestRunDir,
    costReportAvailable: existsSync(join(strategyTestRunDir, 'cost_report.json')),
    executionScope: run.execution_scope ?? null,
  }))
  return await dispatchFinalReportSpawn(state, opts, prompt, frSpawnCount + 1)
}
