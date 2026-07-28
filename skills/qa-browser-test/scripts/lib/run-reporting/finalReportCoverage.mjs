// skills/qa-browser-test/scripts/lib/run-reporting/finalReportCoverage.mjs
// Split out of run-reporting/finalReportStage.mjs's runFinalReport: the coverage-contract
// inputs the final-report prompt carries — the run's three-level coverage summary (Task 8),
// the flattened check_results behind it (Task 6), and the gate waivers the execution stage
// recorded (Phase 2a).
import { join } from 'node:path'
import { readJson } from '../../../../../lib/json-io.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { readProgressTextOrNull } from '../progress-tracking/progressRead.mjs'
import { buildCoverageSummary, buildSetupStepsCounts } from '../run-context/showStatus.mjs'

// Pure: every unit's own check_results, concatenated. Each v2 result.json already carries
// its own check_results[] (commitResultProjection.mjs's check extension), so the summary is
// built from results the scenario tally already read rather than by re-reading every
// result.json a second time. A v1 result has none and contributes none.
export function flattenCheckResults(scenarioResults) {
  return scenarioResults.flatMap((r) => r.check_results || [])
}

// I/O: Task 10 (Gap B) — mirrors showStatus.mjs's loadCoverageSummary composition of the
// SAME exported pure helpers. Stays null/[] for a v1 run (no coverage_execution_manifest.json)
// so buildFinalReportPrompt's v1 rendering is byte-identical to before this wiring.
//
// `gateWaivers` is deliberately NOT gated on the manifest — a run can record a waived gate
// without a frozen manifest on disk. It is read back from the metrics artifact (the
// authoritative record of what was ACTUALLY waived) rather than from the raw waiver file, so
// a waiver for a gate that never violated is not reported as one.
export async function loadCoverageStatus({ runDir, coverageManifest, scenarioResults }) {
  const gateWaivers = (await readJson(join(runDir, 'coverage_v3_metrics.json'), null))?.gate_waivers ?? []
  if (!coverageManifest) return { coverageStatus: null, checkResults: [], gateWaivers }

  const checkResults = flattenCheckResults(scenarioResults)
  const reviewWaiver = await readJson(join(runDir, 'review_waiver.json'), null)
  const progressText = await readProgressTextOrNull(runDir)
  const setupSteps = progressText !== null ? buildSetupStepsCounts(parseTestProgress(progressText).scenarios) : null
  const coverageStatus = buildCoverageSummary({ manifest: coverageManifest, checkResults, setupSteps, reviewWaiver })
  return { coverageStatus, checkResults, gateWaivers }
}
