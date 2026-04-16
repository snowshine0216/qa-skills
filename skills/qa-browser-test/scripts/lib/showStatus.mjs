// showStatus.mjs — render run status to stdout.
//
// Usage (CLI):
//   node showStatus.mjs <runDir> [--json]
//
// Reads task.json, run.json, and any scenario_meta_<id>.json files from runDir.
// Outputs a human-readable status report, or raw JSON with --json.
// Exits 0 on success, 1 if task.json cannot be read.

import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFileSync, existsSync, realpathSync } from 'node:fs'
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

// Pure: build JSON status object for --json mode
export function buildStatusJson(task, run, metas) {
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
    }
  })

  return {
    run_id: task.run_id,
    status: task.status,
    last_active_stage: run?.last_active_stage ?? null,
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
    const metaPath = join(runDir, `scenario_meta_${s.id}.json`)
    if (existsSync(metaPath)) {
      const meta = readJsonSync(metaPath)
      if (meta) metas[s.id] = meta
    }
  }
  return metas
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function main() {
  const args = process.argv.slice(2)
  const runDir = args.find((a) => !a.startsWith('--'))
  const jsonMode = args.includes('--json')

  if (!runDir) {
    console.error('Usage: showStatus.mjs <runDir> [--json]')
    process.exit(1)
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
    console.log(JSON.stringify(buildStatusJson(task, run, metas), null, 2))
    return
  }

  const totalScenarios = task.scenarios?.length ?? 0
  const passCount = task.scenarios?.filter((s) => s.status === 'pass').length ?? 0
  const failCount = task.scenarios?.filter((s) => s.status === 'fail').length ?? 0
  const degradedCount = task.scenarios?.filter((s) => s.status === 'degraded').length ?? 0

  console.log(`\nRun: ${task.run_id}`)
  console.log(`Status: ${task.status}  |  Last stage: ${run.last_active_stage ?? '-'}`)
  console.log(`Scenarios: ${totalScenarios} total  ${passCount} pass  ${failCount} fail  ${degradedCount} degraded\n`)
  console.log('Stages:')
  console.log(formatStageTable(task))
  if (totalScenarios > 0) {
    console.log('\nScenarios:')
    console.log(formatScenarioTable(task, metas))
  }
  console.log()
}

// Main guard — only run when executed directly (handles symlinks via realpathSync)
const _realArgv1 = (() => { try { return realpathSync(process.argv[1]) } catch { return process.argv[1] } })()
if (import.meta.url === `file://${_realArgv1}`) {
  main()
}
