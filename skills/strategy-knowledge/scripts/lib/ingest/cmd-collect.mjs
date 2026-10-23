#!/usr/bin/env node
// CLI command: collect
// Copy raw output files from a source skill run into knowledge/raw/ staging.

import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { collect } from './rawCollector.mjs'
import { expectValue, RequiredValueError } from '../cli-argparse/expectValue.mjs'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))

function usage() {
  console.log('Usage: cmd-collect.mjs <knowledge-dir> --source <skill> --run <key>')
  console.log('')
  console.log('Options:')
  console.log('  --source <skill>   Source skill: qa-plan-orchestrator | qa-browser-test | defects-analysis | customer-defect-triage | rca | qa-plans')
  console.log('  --run <key>        Jira issue key (e.g., BCIN-2681)')
  console.log('  --qa-run <dir>     Explicit qa-plans <FEATURE>/runs/<run-id> (required only with --source qa-plans)')
  console.log('')
  console.log('Examples:')
  console.log('  run.sh collect --source qa-browser-test --run BCIN-2681')
  console.log('  run.sh collect --source qa-plan-orchestrator --run BCED-4945')
  console.log('  run.sh collect --source rca --run BCIN-1234   (approved, posted RCA: output/rca/<key>/rca.md + meta.json)')
}

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

// Parse --source and --run
const args = process.argv.slice(3)
let source = null
let runKey = null
let qaRun = null

try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--source') { const r = expectValue(args, i, '--source'); source = r.value; i = r.nextIndex }
    else if (args[i] === '--qa-run') { const r = expectValue(args, i, '--qa-run'); qaRun = r.value; i = r.nextIndex }
    else if (args[i] === '--run') { const r = expectValue(args, i, '--run'); runKey = r.value; i = r.nextIndex }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  console.error('')
  usage()
  process.exit(2)
}

if ((source === 'qa-plans' && !qaRun) || (qaRun && source !== 'qa-plans')) {
  console.error('Error: --qa-run is required for --source qa-plans and is only valid with that source')
  process.exit(2)
}

// OUTPUT_DIR_OVERRIDE is a test-only escape hatch that lets unit tests point
// the collect at a scoped tmp dir instead of the real repo `output/`, which
// prevents cross-test contamination (see Issue #111).
const outputDir = source === 'qa-plans' ? null
  : process.env.OUTPUT_DIR_OVERRIDE || join(resolveMainRepoRoot({ env: process.env }), 'output')
const rawDir = join(knowledgeDir, 'raw')

try {
  const result = await collect(outputDir, source, runKey, rawDir, qaRun ? { sourceRunDir: qaRun } : {})

  // A refused RCA is a failure, not an empty collect: its caller must not report it as collected.
  if (result.refused) {
    for (const w of result.warnings) console.error(`[collect] ${w}`)
    process.exit(1)
  }

  if (result.warnings.length > 0) {
    for (const w of result.warnings) {
      console.warn(`[collect] Warning: ${w}`)
    }
  }

  if (result.collected.length === 0) {
    console.log('[collect] No files collected.')
    process.exit(0)
  }

  console.log(`[collect] Collected ${result.collected.length} file${result.collected.length === 1 ? '' : 's'} from ${source}/${runKey}`)
  for (const f of result.collected) {
    const rel = f.replace(knowledgeDir + '/', '')
    console.log(`  → raw/${rel.replace(/^.*raw\//, '')}`)
  }

  console.log('')
  console.log('[strategy-knowledge] New test lessons available.')
  // An RCA compiles one collected revision, so the advisory names <KEY>/<commentId> (review B1).
  console.log(`  Run: bash skills/strategy-knowledge/scripts/run.sh compile --source ${source} --run ${result.compileRun ?? runKey}`)

} catch (err) {
  console.error(`[collect] Error: ${err.message}`)
  process.exit(1)
}
