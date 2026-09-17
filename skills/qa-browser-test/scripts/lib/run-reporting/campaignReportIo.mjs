// skills/qa-browser-test/scripts/lib/run-reporting/campaignReportIo.mjs
// I/O: qbt-campaign-report-io/v1 — reading a feature's runs/ tree into the pure rollup's
// inputs, and writing `campaign_report.{json,md}` at the feature root.
//
// Two callers write in-pipeline and neither may fail its caller: the final_report close
// seam (finalReportClose.mjs) and the `--invalidate` stamp (runInvalidationCli.mjs). Both
// hold the run's completed/stamped state IN MEMORY only — the dispatcher persists after
// the handler returns (stageHandlerRun.mjs) — so they pass `current = { runDir, task, run }`
// and this module lets those values REPLACE the disk copies for that one run dir (XS-1).
// The `campaign-report <featureRoot>` verb (campaignReportCli.mjs) is the on-demand path.
import { basename, join } from 'node:path'
import { nowIso, readJson, writeFileAtomic, writeJsonAtomic } from '../../../../../lib/json-io.mjs'
import { listRuns } from '../../../../../lib/run-trace/runRegistry.mjs'
import { classifyRunInvalidation, runsLayoutOf } from '../run-context/runInvalidation.mjs'
import { listInvalidatedRuns, readRunInvalidation } from '../run-context/runInvalidationIo.mjs'
import { listUnitDirNames, scenarioContainerDir, unitMetaPath } from '../unit-commit/unitContainer.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { EXECUTION_SCOPE_FILENAME } from '../scenario-execution/executionScope.mjs'
import { readUnitScenarioResults } from './finalReportScenarios.mjs'
import { buildCampaignReport, renderCampaignReportMd } from './campaignReport.mjs'

const COVERAGE_MANIFEST_FILENAME = 'coverage_execution_manifest.json'

// meta.json's completed_at (falling back to orchestrator_completed_at) per unit dir — the
// instant for a result.json that carries none (XS-6). Units without either are omitted.
async function readUnitCompletionInstants(runDir) {
  const names = await listUnitDirNames(runDir)
  const entries = await Promise.all(names.map(async (unitId) => {
    const meta = await readJson(unitMetaPath(scenarioContainerDir(runDir, unitId)), null)
    return [unitId, meta?.completed_at ?? meta?.orchestrator_completed_at ?? null]
  }))
  return Object.fromEntries(entries.filter(([, instant]) => instant != null))
}

// Fail-open on purpose: the plan sha is a pass-through label, and a run whose objects
// aggregate is unreadable must still appear in the Runs table (with plan `—`).
const readPlanSha = async (runDir) => (await readObjectsManifest(runDir).catch(() => null))?.source_plan_sha256 ?? null

const overrideFor = (current, runDir) => (current && current.runDir === runDir ? current : null)

// One runs/ entry → either `{ run }` (the pure model's run input) or `{ skipped }`.
async function collectRun(entry, current) {
  const snapshot = await readRunInvalidation(entry.runDir)
  const override = overrideFor(current, entry.runDir)
  const task = override?.task ?? snapshot.task
  const run = override?.run ?? snapshot.run
  if (!override && (snapshot.failures.length > 0 || (task == null && run == null))) {
    return { skipped: { run_id: entry.runId, reason: 'state_unreadable' } }
  }
  const classification = override
    ? classifyRunInvalidation({
      run, task, entryNames: snapshot.entryNames, dirName: snapshot.layout.dirName, underRuns: snapshot.layout.underRuns,
    })
    : snapshot.classification
  const [scope, manifest, results, unit_completed_at, plan_sha256] = await Promise.all([
    readJson(join(entry.runDir, EXECUTION_SCOPE_FILENAME), null),
    readJson(join(entry.runDir, COVERAGE_MANIFEST_FILENAME), null),
    readUnitScenarioResults(entry.runDir),
    readUnitCompletionInstants(entry.runDir),
    readPlanSha(entry.runDir),
  ])
  return { run: { run_id: entry.runId, run, task, scope, manifest, results, unit_completed_at, plan_sha256, classification } }
}

// Feature-level `invalidated-*` dirs only; runs/ rows are classified per run above.
const legacyRowsOf = async (featureRoot) => (await listInvalidatedRuns(featureRoot)).filter((row) => row.location !== 'runs')

/**
 * `{ runs, legacyRows, skippedRuns }` for buildCampaignReport. runs are in listRuns order
 * (dir-name sort). A runs/ root that exists but cannot be listed yields zero runs and one
 * skipped row `{ run_id: 'runs', reason: 'runs_unreadable' }`; a missing runs/ is an
 * unstarted feature (empty). `current` replaces the disk task/run for its run dir.
 */
export async function collectCampaignInputs(featureRoot, { current = null } = {}) {
  const listed = listRuns({ runsRoot: join(featureRoot, 'runs') })
  if (listed.error) {
    return { runs: [], legacyRows: await legacyRowsOf(featureRoot), skippedRuns: [{ run_id: 'runs', reason: 'runs_unreadable' }] }
  }
  const collected = await Promise.all(listed.runs.map((entry) => collectRun(entry, current)))
  return {
    runs: collected.filter((c) => c.run).map((c) => c.run),
    legacyRows: await legacyRowsOf(featureRoot),
    skippedRuns: collected.filter((c) => c.skipped).map((c) => c.skipped),
  }
}

export const campaignReportPath = (featureRoot) => join(featureRoot, 'campaign_report.md')

/** JSON first, then markdown, both atomic — the markdown is never newer than its model. */
export async function writeCampaignReport(featureRoot, model) {
  await writeJsonAtomic(join(featureRoot, 'campaign_report.json'), model)
  await writeFileAtomic(campaignReportPath(featureRoot), renderCampaignReportMd(model))
  return { path: campaignReportPath(featureRoot) }
}

/** Collect → build → write for one feature root. Throws on any I/O failure. */
export async function generateCampaignReport(featureRoot, { current = null, generatedAt = nowIso() } = {}) {
  const inputs = await collectCampaignInputs(featureRoot, { current })
  const model = buildCampaignReport({ featureKey: basename(featureRoot), ...inputs, generatedAt })
  const { path } = await writeCampaignReport(featureRoot, model)
  return { model, path }
}

/**
 * The in-pipeline hook. Never throws and never changes the caller's exit code: a run dir
 * outside `<feature>/runs/` is `{ written: false, reason: 'not_under_runs' }` silently, and
 * every other failure becomes `{ written: false, reason }` with exactly one warn line —
 * a lost rollup is a lost convenience, never a lost run.
 */
export async function writeCampaignReportBestEffort({ runDir, current = null }) {
  try {
    const layout = runsLayoutOf(runDir)
    if (!layout.underRuns) return { written: false, reason: 'not_under_runs' }
    const { path } = await generateCampaignReport(layout.featureRoot, { current })
    return { written: true, path }
  } catch (error) {
    const reason = error?.message ?? String(error)
    console.warn(`campaign_report skipped: ${reason}`)
    return { written: false, reason }
  }
}
