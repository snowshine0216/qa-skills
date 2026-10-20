import { currentCheckpointResults } from '../progress-tracking/checkpointCredit.mjs'
// showStatus.mjs — render run status to stdout.
//
// Usage (CLI):
//   node showStatus.mjs <runDir> [--json]
//
// Reads task.json, run.json, and any scenario_meta_<id>.json files from runDir.
// Outputs a human-readable status report, or raw JSON with --json.
// Exits 0 on success, 1 if task.json cannot be read.

import { join } from 'node:path'
import { readFileSync, existsSync, realpathSync } from 'node:fs'
import { STAGE_ORDER } from './workflowState.mjs'
import { listInvalidatedRuns, readRunInvalidation } from './runInvalidationIo.mjs'
import { formatInvalidationBanner, formatInvalidatedRuns } from './showStatusInvalidation.mjs'
import { aggregateStatus } from '../coverage-contract/statusAggregate.mjs'
import { parseTestProgress } from '../progress-tracking/parseTestProgress.mjs'
import { readProgress } from '../progress-tracking/progressRepository.mjs'
import { readObjectsManifest } from '../object-provisioning/objectsManifest.mjs'
import { diagnoseProjection, materializeProjection } from '../coverage-contract/manifestReconcile.mjs'
import { readLiveProgress } from '../execution-control/liveProgressRepository.mjs'
import { formatLiveProgress } from '../execution-control/liveProgress.mjs'
import { buildV3CoverageSummary } from '../execution-control/versionAdapters.mjs'
// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

const STATUS_ICON = {
  completed: '✓',
  in_progress: '▶',
  pending: '·',
  skipped: '–',
  error: '✗',
  degraded: '⚠',
  pass: '✓',
  fail: '✗',
  blocked: '⊘',
}

function icon(status) {
  return STATUS_ICON[status] ?? '?'
}

// Pure: render stage status table from task.stages
export function formatStageTable(task) {
  const rows = STAGE_ORDER.map((name) => {
    const stage = task.stages?.[name] ?? { status: 'pending' }
    return `  ${icon(stage.status)} ${name.padEnd(30)} ${stage.status}`
  })
  return rows.join('\n')
}

// Pure: render per-scenario table, enriched with meta. `manifest` (spec gap fix,
// review follow-up Task 2), when passed, materializes task.scenarios against its
// browser units first — a manifest unit missing from task.scenarios appears as its own
// pending row instead of being absent from the table entirely. Omitted (v1 callers, or
// a v1 run with no manifest) renders exactly task.scenarios, byte-identical to before
// this fix.
export function formatScenarioTable(task, metas, manifest = null) {
  const rawScenarios = task.scenarios ?? []
  const scenarios = manifest ? materializeProjection({ manifest, scenarios: rawScenarios }).scenarios : rawScenarios
  if (scenarios.length === 0) return '  (no scenarios)'
  const rows = scenarios.map((s) => {
    const meta = metas?.[s.id]
    const wikiCol = meta?.wiki_articles != null ? String(meta.wiki_articles) : '-'
    const fbCol = meta?.fallback_used ? ' [fallback]' : ''
    const status = s.credit_status && s.credit_status !== s.status ? `${s.status} (historical; current credit: ${s.credit_status})` : s.status
    return `  ${icon(s.credit_status ?? s.status)} ${String(s.id ?? '').padEnd(16)} ${String(s.title ?? '').padEnd(30)} ${String(status ?? '').padEnd(10)} wiki:${wikiCol}${fbCol}`
  })
  return rows.join('\n')
}

// Pure: total/done setup-step counts across a run's v2 execution units (parseTestProgress's
// `scenario.setup_steps[]`, Task 4). v1 units carry no `setup_steps` field at all — `|| []`
// makes those contribute nothing, so a v1 run reports {total: 0, done: 0} rather than crashing.
export function buildSetupStepsCounts(v2Scenarios) {
  const steps = (v2Scenarios || []).flatMap((s) => s.setup_steps || [])
  return { total: steps.length, done: steps.filter((s) => s.done).length }
}

// Pure: fix A1 (Task 2) — manifest-aware scenario denominators. For a v1 run (`manifest`
// null) this is exactly `taskScenarios`'s raw counts, byte-identical to before this fix.
// For a v2 run, `taskScenarios` is materialized against the manifest's browser execution
// units first — one entry per unit, missing ones seeded pending — so a truncated or
// stale projection can never undercount Total. `missing`/`extra` surface the raw drift
// (before materialization) as a diagnostic, never silently absorbed.
export function buildScenarioTotals({ manifest, taskScenarios = [] } = {}) {
  const countBy = (scenarios, status) => scenarios.filter((s) => (s.credit_status ?? s.status) === status).length
  if (!manifest) {
    return {
      total: taskScenarios.length,
      pass: countBy(taskScenarios, 'pass'),
      fail: countBy(taskScenarios, 'fail'),
      degraded: countBy(taskScenarios, 'degraded'),
      missing: [],
      extra: [],
    }
  }
  const { missing, extra } = diagnoseProjection({ manifest, scenarios: taskScenarios })
  const { scenarios: materialized } = materializeProjection({ manifest, scenarios: taskScenarios })
  return {
    total: materialized.length,
    pass: countBy(materialized, 'pass'),
    fail: countBy(materialized, 'fail'),
    degraded: countBy(materialized, 'degraded'),
    missing,
    extra,
  }
}

// Pure: the Task 8 three-level coverage summary — strict status precedence (statusAggregate.mjs)
// plus setup-step progress (Task 4's v2 projection), for a single run. Returns null when there
// is no v2 manifest for this run (a v1 run never produced coverage_execution_manifest.json),
// so v1 --json output is completely unaffected by this field's presence.
export function buildCoverageSummary({ manifest, checkResults, setupSteps = null, reviewWaiver = null, unitJournal = null } = {}) {
  if (!manifest) return null
  const v3 = buildV3CoverageSummary({ manifest, unitJournal, setupSteps, reviewWaiver })
  if (v3) return v3
  const aggregate = aggregateStatus(manifest, checkResults || [], reviewWaiver)
  return {
    ...aggregate,
    counts: {
      ...aggregate.counts,
      setup_steps_total: setupSteps?.total ?? 0,
      setup_steps_done: setupSteps?.done ?? 0,
    },
  }
}

// Pure: build JSON status object for --json mode. `checkResultsById` (coverage-contract
// v2, Task 6) is an optional map of scenario/unit id -> its result.json check_results[]
// (see checkResult.mjs's deriveCheckResults) — omitted or missing entries default to []
// so v1 runs (no coverage_execution_manifest.json, no check_results anywhere) see an
// empty checks[] rather than undefined. `coverage` (Task 8) is a precomputed
// buildCoverageSummary() result, or null for a v1 run — this function stays pure and
// never derives it itself. `manifest` (spec gap fix, review follow-up Task 2), when
// passed, materializes task.scenarios against its browser units first, so the
// scenarios[] array — and therefore its length — reflects the manifest's browser-unit
// count rather than a possibly-truncated raw task.scenarios. Omitted (v1 callers, or a
// v1 run with no manifest) is byte-identical to before this fix.
export function buildStatusJson(task, run, metas, checkResultsById = {}, coverage = null, manifest = null, invalidation = { current: null, runs: [] }, liveProgress = null) {
  const stages = STAGE_ORDER.map((name) => ({
    name,
    ...(task.stages?.[name] ?? { status: 'pending' }),
  }))

  const rawScenarios = task.scenarios ?? []
  const projectedScenarios = manifest ? materializeProjection({ manifest, scenarios: rawScenarios }).scenarios : rawScenarios

  const scenarios = projectedScenarios.map((s) => {
    const meta = metas?.[s.id] ?? null
    return {
      id: s.id,
      title: s.title ?? '',
      priority: s.priority ?? '',
      status: s.status ?? 'pending',
      ...(s.credit_status !== undefined ? { credit_status: s.credit_status } : {}),
      steps_pass: s.steps_pass ?? 0,
      wiki_articles: meta?.wiki_articles ?? null,
      lessons_in: meta?.lessons_in ?? null,
      lessons_out: meta?.lessons_out ?? null,
      fallback_used: meta?.fallback_used ?? null,
      agent_runtime: meta?.agent_runtime ?? null,
      checks: checkResultsById?.[s.id] ?? [],
    }
  })

  return {
    run_id: task.run_id,
    status: task.status,
    started_at: run?.started_at ?? null,
    updated_at: task.updated_at ?? null,
    stages,
    scenarios,
    coverage,
    invalidation: invalidation.current,
    invalidated_runs: invalidation.runs,
    live_progress: liveProgress,
  }
}

// ---------------------------------------------------------------------------
// I/O helpers
// ---------------------------------------------------------------------------

function readJsonSync(path, fallback = null) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return fallback
  }
}

function loadMetas(runDir, scenarios) {
  const metas = {}
  for (const s of scenarios) {
    const metaPath = join(runDir, 'scenarios', s.id, 'meta.json')
    if (existsSync(metaPath)) {
      const meta = readJsonSync(metaPath)
      if (meta) metas[s.id] = meta
    }
  }
  return metas
}

// coverage-contract v2 (Task 6): read each scenario's result.json check_results[] (written
// by commitResultProjection.mjs's check extension). A v1 result.json (no check_results
// field) or a missing result.json simply contributes nothing — buildStatusJson's own
// `?? []` default covers the gap.
function loadCheckResultsById(runDir, scenarios) {
  const byId = {}
  for (const s of scenarios) {
    const resultPath = join(runDir, 'scenarios', s.id, 'result.json')
    if (!existsSync(resultPath)) continue
    const result = readJsonSync(resultPath)
    if (Array.isArray(result?.check_results)) byId[s.id] = result.check_results
  }
  return byId
}

// coverage-contract v2 (Task 8): the run-level three-level coverage summary. Returns
// null for a v1 run (no coverage_execution_manifest.json on disk at all) so both the
// Status reads use the repository context and retain strict presentation validation.
async function loadSetupSteps(runDir) {
  try {
    const progress = await readProgress(runDir)
    return buildSetupStepsCounts(progress.parsed.scenarios)
  } catch {
    return null
  }
}

async function loadCoverageSummary(runDir, checkResultsById) {
  const manifestPath = join(runDir, 'coverage_execution_manifest.json')
  if (!existsSync(manifestPath)) return null

  let coverageManifest
  try {
    coverageManifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (err) {
    return { status: 'error', error: `coverage_execution_manifest.json is present but could not be parsed: ${err.message}` }
  }

  const reviewWaiver = readJsonSync(join(runDir, 'review_waiver.json'))
  const setupSteps = await loadSetupSteps(runDir)

  let checkResults = Object.values(checkResultsById || {}).flat()
  if (coverageManifest.coverage_contract_version === 2) {
    const progress = await readProgress(runDir).catch((error) => { if (error.code === 'PROGRESS_MISSING') return null; throw error })
    if (progress?.checkpointPresentation || checkResults.some((c) => c.presentation_provenance)) checkResults = await currentCheckpointResults(runDir, coverageManifest, progress ?? {})
  }
  const unitJournal = coverageManifest.coverage_contract_version === 3
    ? readJsonSync(join(runDir, 'coverage_v3_unit_journal.json')) : null
  return buildCoverageSummary({ manifest: coverageManifest, checkResults, setupSteps, reviewWaiver, unitJournal })
}

function printCoverageSummary(coverage) {
  if (!coverage) return
  if (coverage.status === 'error') {
    console.error(`\nCoverage: ERROR — ${coverage.error}`)
    return
  }
  const c = coverage.counts
  console.log(`\nCoverage: ${coverage.status}${coverage.review_waived ? ' (review_waived: true)' : ''}`)
  console.log(`  source_scenarios: ${c.source_scenarios}  browser_units: ${c.browser_units}  unsupported_units: ${c.unsupported_units}`)
  if (coverage.version === 3) {
    console.log(`  unit_statuses: ${JSON.stringify(c.unit_statuses)}`)
    return
  }
  console.log(`  master_checks: ${c.master_checks} (${c.master_pass} pass)  parity_canaries: ${c.parity_canaries} (${c.parity_canaries_pass} pass)  conditional_activated: ${c.conditional_activated} (${c.conditional_activated_pass} pass)`)
  console.log(`  setup_steps: ${c.setup_steps_done}/${c.setup_steps_total}`)
}

function loadObjectMetas(runDir, manifest) {
  const out = {}
  for (const o of [...(manifest?.strategy_objects || []), ...(manifest?.standalone_files || [])]) {
    const metaPath = join(runDir, 'objects', o.name, 'meta.json')
    if (existsSync(metaPath)) out[o.name] = readJsonSync(metaPath)
  }
  return out
}

export function formatObjectsTable(manifest, metas) {
  const all = [...(manifest?.strategy_objects || []), ...(manifest?.standalone_files || [])]
  if (all.length === 0) return '  (no objects)'
  return all.map((o) => {
    const errs = (o.errors || []).length
    const fb = metas?.[o.name]?.fallback_used ? ' [fallback]' : ''
    return `  ${icon(o.status)} ${String(o.name).padEnd(34)} ${String(o.status).padEnd(12)} errors:${errs}${fb}`
  }).join('\n')
}

function canonicalUsage(usage) {
  return usage?.canonical ?? usage
}

function printUsage(usage) {
  const canonical = canonicalUsage(usage)
  if (!canonical?.totals) return
  const t = canonical.totals
  console.log(`Usage: Tokens: ${t.total_tokens}  Tool uses: ${t.tool_uses}  Duration ms: ${t.duration_ms}  (${canonical.coverage_status})`)
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

async function main() {
  const args = process.argv.slice(2)
  const runDir = args.find((a) => !a.startsWith('--'))
  const jsonMode = args.includes('--json')

  if (!runDir) {
    console.error('Usage: showStatus.mjs <runDir> [--json]')
    process.exit(1)
  }

  const current = await readRunInvalidation(runDir)

  const taskPath = join(runDir, 'task.json')
  let task = readJsonSync(taskPath)
  if (!task) {
    console.error(`Error: Cannot read task.json from ${runDir}`)
    process.exit(1)
  }

  const progress = await readProgress(runDir).catch((error) => { if (error.code === 'PROGRESS_MISSING') return null; throw error })
  if (progress?.parsed?.scenarios.some((s) => s.credit_status !== undefined)) {
    const byId = new Map(progress.parsed.scenarios.map((s) => [s.id, s]))
    task = { ...task, scenarios: (task.scenarios || []).map((s) => ({ ...s, credit_status: byId.get(s.id)?.credit_status ?? s.status })) }
  }
  const run = readJsonSync(join(runDir, 'run.json'), {})
  const metas = loadMetas(runDir, task.scenarios ?? [])

  const checkResultsById = loadCheckResultsById(runDir, task.scenarios ?? [])
  const coverage = await loadCoverageSummary(runDir, checkResultsById)

  // Fix A1 (Task 2) / spec gap fix (review follow-up, Task 2): manifest-aware
  // denominators AND scenario rows — when a frozen coverage manifest is on disk, both
  // the --json scenarios[] array (buildStatusJson) and the plain-text totals/table
  // (buildScenarioTotals/formatScenarioTable) derive from the materialized projection
  // (one entry per browser unit), never raw task.scenarios, so a truncated/stale
  // projection can never undercount OR hide a missing unit's row. Read once, up front,
  // so both output modes see the same value. Read directly (not via
  // loadCoverageSummary, which returns the derived aggregate, not the raw manifest) — a
  // missing or unparseable manifest degrades to null here exactly like every other
  // optional sidecar this module reads.
  const coverageManifestPath = join(runDir, 'coverage_execution_manifest.json')
  const coverageManifestForTotals = existsSync(coverageManifestPath) ? readJsonSync(coverageManifestPath) : null

  const rows = current.layout.featureRoot
    ? await listInvalidatedRuns(current.layout.featureRoot)
    : null
  if (jsonMode) {
    console.log(JSON.stringify(buildStatusJson(task, run, metas, checkResultsById, coverage, coverageManifestForTotals, {
      current: current.classification, runs: rows ?? [],
    }, readLiveProgress(runDir)), null, 2))
    return
  }

  const totals = buildScenarioTotals({ manifest: coverageManifestForTotals, taskScenarios: task.scenarios ?? [] })

  console.log(`\nRun: ${task.run_id}`)
  console.log(`Status: ${task.status}`)
  const banner = formatInvalidationBanner(current.classification)
  if (banner) console.log(banner)
  console.log(`Scenarios: ${totals.total} total  ${totals.pass} pass  ${totals.fail} fail  ${totals.degraded} degraded\n`)
  if (totals.missing.length > 0 || totals.extra.length > 0) {
    console.log(
      `  ⚠ projection drift — missing: ${totals.missing.length ? totals.missing.join(', ') : '(none)'}` +
      `  extra: ${totals.extra.length ? totals.extra.join(', ') : '(none)'}\n`
    )
  }
  console.log('Stages:')
  console.log(formatStageTable(task))
  if (totals.total > 0) {
    console.log('\nScenarios:')
    console.log(formatScenarioTable(task, metas, coverageManifestForTotals))
  }
  const invalidatedSection = formatInvalidatedRuns(rows)
  if (invalidatedSection) console.log(`\n${invalidatedSection}`)

  printCoverageSummary(coverage)
  console.log(`\n${formatLiveProgress(readLiveProgress(runDir))}`)

  // Best-effort, like every other optional sidecar this module reads (see
  // loadCoverageSummary above) — a missing or unreadable objects manifest degrades to
  // no Objects section rather than crashing the Status CLI. Unlike reproReportBuilder.mjs
  // (a build artifact, which must fail closed on OBJECTS_LAYOUT_AMBIGUOUS/
  // OBJECTS_MIGRATION_REQUIRED/corrupt-store), this is a read-only display path — the
  // degrade-to-null behavior is intentional and stays. The one gap: a genuine fail-closed
  // condition used to vanish with zero trace. Log it so it is at least visible on the CLI.
  const manifest = await readObjectsManifest(runDir).catch((err) => {
    console.warn(`Objects: unavailable (${err.code ?? err.message})`)
    return null
  })
  if (manifest) {
    const objectMetas = loadObjectMetas(runDir, manifest)
    console.log('\nObjects:')
    console.log(formatObjectsTable(manifest, objectMetas))
  }
  const usage = readJsonSync(join(runDir, 'run_usage.json'))
  printUsage(usage)

  console.log()
}

// Main guard — only run when executed directly (handles symlinks via realpathSync)
const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (import.meta.url === `file://${_realArgv1}`) {
  main()
}
