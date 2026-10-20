import { currentCheckpointResults } from '../progress-tracking/checkpointCredit.mjs'
import { readProgressOrNull } from '../progress-tracking/progressRead.mjs'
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
import { buildV3ExecutionView } from '../coverage-contract/executionContractV3.mjs'
import { aggregateV3Run } from '../coverage-contract/statusAggregate.mjs'
import { eventsForView } from '../coverage-contract/scopedJournal.mjs'

// Pure: every unit's own check_results, concatenated. Each v2 result.json already carries
// its own check_results[] (commitResultProjection.mjs's check extension), so the summary is
// built from results the scenario tally already read rather than by re-reading every
// result.json a second time. A v1 result has none and contributes none.
export function flattenCheckResults(scenarioResults) {
  return scenarioResults.flatMap((r) => r.check_results || [])
}

const terminalV3Status = (campaigns, units, statuses) => {
  const campaignIds = campaigns.map((campaign) => campaign.id)
  const masters = units.filter((unit) => unit.role === 'master')
  const completeTopology = campaignIds.length > 0
    && new Set(campaignIds).size === campaignIds.length
    && masters.length === campaignIds.length
    && campaignIds.every((id) => masters.filter((unit) => unit.campaign_id === id).length === 1)
  if (!completeTopology) return 'partial'
  const values = units.map((unit) => statuses.get(unit.unit_id))
  if (values.some((value) => ['fail', 'flaky'].includes(value))) return 'fail'
  if (values.includes('blocked')) return 'blocked'
  const mastersPass = units.filter((unit) => unit.role === 'master')
    .every((unit) => statuses.get(unit.unit_id) === 'pass')
  const canariesSettled = units.filter((unit) => unit.role === 'canary')
    .every((unit) => ['pass', 'conditional'].includes(statuses.get(unit.unit_id)))
  if (!mastersPass || !canariesSettled) return 'partial'
  const canaries = units.filter((unit) => unit.role === 'canary')
  return canaries.length > 0 && canaries.every((unit) => statuses.get(unit.unit_id) === 'pass')
    ? 'pass_with_parity'
    : 'pass'
}

const checkCount = (units) => units.reduce((total, unit) => total + (unit.check_ids?.length ?? 0), 0)

export function buildV3CoverageSummary({ manifest, journal, reviewWaiver = null }) {
  const view = buildV3ExecutionView(manifest)
  const events = eventsForView(view, journal?.events)
  const { statuses } = aggregateV3Run(view, events)
  const masters = view.units.filter((unit) => unit.role === 'master')
  const canaries = view.units.filter((unit) => unit.role === 'canary')
  const activated = canaries.filter((unit) => statuses.get(unit.unit_id) !== 'conditional')
  return {
    status: terminalV3Status(view.campaigns, view.units, statuses),
    counts: {
      source_scenarios: view.campaigns.length,
      browser_units: view.units.filter((unit) => unit.route === 'browser').length,
      unsupported_units: view.units.filter((unit) => statuses.get(unit.unit_id) === 'unsupported').length,
      master_checks: checkCount(masters),
      master_pass: checkCount(masters.filter((unit) => statuses.get(unit.unit_id) === 'pass')),
      parity_canaries: checkCount(canaries),
      parity_canaries_pass: checkCount(canaries.filter((unit) => statuses.get(unit.unit_id) === 'pass')),
      conditional_total: canaries.length,
      conditional_activated: activated.length,
      conditional_activated_pass: activated.filter((unit) => statuses.get(unit.unit_id) === 'pass').length,
      setup_steps_total: 0,
      setup_steps_done: 0,
    },
    review_waived: reviewWaiver != null,
  }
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

  let checkResults = flattenCheckResults(scenarioResults)
  const reviewWaiver = await readJson(join(runDir, 'review_waiver.json'), null)
  if (coverageManifest.coverage_contract_version === 3) {
    const byId = new Map((coverageManifest.checks || []).map((c) => [c.check_id, c]))
    checkResults = checkResults.map((row) => {
      const c = byId.get(row.check_id)
      if (!c || !c.action?.trim() || !c.oracle?.trim()) throw Object.assign(new Error('CHECKPOINT_DESCRIPTION_INVALID'), { code: 'CHECKPOINT_DESCRIPTION_INVALID' })
      return { ...row, checkpoint_generator_contract_version: 1, action: c.action, expected: c.oracle, description: `${c.action} → ${c.oracle}` }
    })
    const journal = await readJson(join(runDir, 'coverage_v3_unit_journal.json'), { events: [] })
    return { coverageStatus: buildV3CoverageSummary({ manifest: coverageManifest, journal, reviewWaiver }), checkResults, gateWaivers }
  }
  const progress = await readProgressOrNull(runDir)
  if (progress?.checkpointPresentation || checkResults.some((c) => c.presentation_provenance)) {
    checkResults = await currentCheckpointResults(runDir, coverageManifest, progress ?? {})
  }
  const setupSteps = progress ? buildSetupStepsCounts(progress.parsed.scenarios) : null
  const coverageStatus = buildCoverageSummary({ manifest: coverageManifest, checkResults, setupSteps, reviewWaiver })
  return { coverageStatus, checkResults, gateWaivers }
}
