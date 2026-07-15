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
import { writeJsonAtomic } from '../../../../lib/json-io.mjs'
import { STAGE_ORDER } from './workflowState.mjs'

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

// Pure: render per-scenario table, enriched with meta
export function formatScenarioTable(task, metas) {
  const scenarios = task.scenarios ?? []
  if (scenarios.length === 0) return '  (no scenarios)'
  const rows = scenarios.map((s) => {
    const meta = metas?.[s.id]
    const wikiCol = meta?.wiki_articles != null ? String(meta.wiki_articles) : '-'
    const fbCol = meta?.fallback_used ? ' [fallback]' : ''
    return `  ${icon(s.status)} ${String(s.id ?? '').padEnd(16)} ${String(s.title ?? '').padEnd(30)} ${String(s.status ?? '').padEnd(10)} wiki:${wikiCol}${fbCol}`
  })
  return rows.join('\n')
}

// Pure: build JSON status object for --json mode. `checkResultsById` (coverage-contract
// v2, Task 6) is an optional map of scenario/unit id -> its result.json check_results[]
// (see checkResult.mjs's deriveCheckResults) — omitted or missing entries default to []
// so v1 runs (no coverage_execution_manifest.json, no check_results anywhere) see an
// empty checks[] rather than undefined.
export function buildStatusJson(task, run, metas, checkResultsById = {}) {
  const stages = STAGE_ORDER.map((name) => ({
    name,
    ...(task.stages?.[name] ?? { status: 'pending' }),
  }))

  const scenarios = (task.scenarios ?? []).map((s) => {
    const meta = metas?.[s.id] ?? null
    return {
      id: s.id,
      title: s.title ?? '',
      priority: s.priority ?? '',
      status: s.status ?? 'pending',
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
// by atomicUnitCommit.mjs's extendResultWithChecks). A v1 result.json (no check_results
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

  try {
    const { reconcileFromDisk } = await import('./reconciler.mjs')
    await reconcileFromDisk(runDir)
  } catch (err) {
    if (/^LEGACY_LAYOUT/.test(err.message)) {
      console.error(err.message)
      process.exit(2)
    }
    // non-fatal — continue with stale state
  }

  const taskPath = join(runDir, 'task.json')
  const task = readJsonSync(taskPath)
  if (!task) {
    console.error(`Error: Cannot read task.json from ${runDir}`)
    process.exit(1)
  }

  const run = readJsonSync(join(runDir, 'run.json'), {})
  const metas = loadMetas(runDir, task.scenarios ?? [])

  if (jsonMode) {
    const checkResultsById = loadCheckResultsById(runDir, task.scenarios ?? [])
    console.log(JSON.stringify(buildStatusJson(task, run, metas, checkResultsById), null, 2))
    return
  }

  const totalScenarios = task.scenarios?.length ?? 0
  const passCount = task.scenarios?.filter((s) => s.status === 'pass').length ?? 0
  const failCount = task.scenarios?.filter((s) => s.status === 'fail').length ?? 0
  const degradedCount = task.scenarios?.filter((s) => s.status === 'degraded').length ?? 0

  console.log(`\nRun: ${task.run_id}`)
  console.log(`Status: ${task.status}`)
  console.log(`Scenarios: ${totalScenarios} total  ${passCount} pass  ${failCount} fail  ${degradedCount} degraded\n`)
  console.log('Stages:')
  console.log(formatStageTable(task))
  if (totalScenarios > 0) {
    console.log('\nScenarios:')
    console.log(formatScenarioTable(task, metas))
  }

  const manifest = readJsonSync(join(runDir, 'objects_to_create.json'))
  if (manifest) {
    const objectMetas = loadObjectMetas(runDir, manifest)
    console.log('\nObjects:')
    console.log(formatObjectsTable(manifest, objectMetas))
  }
  try {
    const { aggregateRunUsage } = await import('./runUsageAggregator.mjs')
    const fresh = await aggregateRunUsage({ runDir })
    if (fresh.canonical.coverage_status !== 'not_reported') {
      await writeJsonAtomic(join(runDir, 'run_usage.json'), fresh.canonical)
    }
  } catch (_) {}
  const usage = readJsonSync(join(runDir, 'run_usage.json'))
  printUsage(usage)

  console.log()
}

// Main guard — only run when executed directly (handles symlinks via realpathSync)
const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (import.meta.url === `file://${_realArgv1}`) {
  main()
}
