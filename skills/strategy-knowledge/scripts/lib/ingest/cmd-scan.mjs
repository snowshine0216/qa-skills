#!/usr/bin/env node
// CLI command: scan
// Scan source skill output directories for uncollected raw output.
// Reports what can be collected without performing any action.

import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const ALLOWED_SOURCES = ['qa-plan-orchestrator', 'qa-browser-test', 'defects-analysis']
const JIRA_KEY_REGEX = /^[A-Z][A-Z0-9]+-\d+$/

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('Usage: cmd-scan.mjs <knowledge-dir>')
  console.log('')
  console.log('Scans output/ for source skill runs not yet collected into knowledge/raw/.')
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

// OUTPUT_DIR_OVERRIDE is a test-only escape hatch that lets unit tests point
// the scan at a scoped tmp dir instead of the real repo `output/`, which
// prevents cross-test contamination (see Issue #111).
const outputDir = process.env.OUTPUT_DIR_OVERRIDE
  || join(resolveMainRepoRoot({ env: process.env }), 'output')
const rawDir = join(knowledgeDir, 'raw')

const uncollected = []

if (existsSync(outputDir)) {
  for (const source of ALLOWED_SOURCES) {
    const sourceDir = join(outputDir, source)
    if (!existsSync(sourceDir)) continue

    let runs = []
    try {
      runs = readdirSync(sourceDir, { withFileTypes: true })
        .filter(e => e.isDirectory())
        .map(e => e.name)
    } catch {
      continue
    }

    for (const run of runs) {
      if (!JIRA_KEY_REGEX.test(run)) continue
      const rawRunDir = join(rawDir, source, run)
      if (!existsSync(rawRunDir)) {
        uncollected.push({ source, run })
      }
    }
  }
}

if (uncollected.length === 0) {
  console.log('[scan] No uncollected runs found.')
  process.exit(0)
}

console.log(`[scan] ${uncollected.length} uncollected run${uncollected.length === 1 ? '' : 's'}:`)
console.log('')
for (const { source, run } of uncollected) {
  console.log(`  ${source}/${run}`)
  console.log(`    Run: bash skills/strategy-knowledge/scripts/run.sh collect --source ${source} --run ${run}`)
}
