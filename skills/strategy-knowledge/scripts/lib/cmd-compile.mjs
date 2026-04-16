#!/usr/bin/env node
// CLI command: compile
// Compile raw output into a wiki article via LLM synthesis.

import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compile } from './articleCompiler.mjs'

const JIRA_KEY_REGEX = /^[A-Z][A-Z0-9]+-\d+$/

const __dirname = dirname(fileURLToPath(import.meta.url))

function usage() {
  console.log('Usage: cmd-compile.mjs <knowledge-dir> --source <skill> --run <key>')
  console.log('')
  console.log('Options:')
  console.log('  --source <skill>   Source skill: qa-plan-orchestrator | qa-browser-test | defects-analysis')
  console.log('  --run <key>        Jira issue key (e.g., BCIN-2681)')
  console.log('')
  console.log('Environment:')
  console.log('  SPAWN_BRIDGE       Required — LLM bridge (e.g., SPAWN_BRIDGE=claude)')
  console.log('')
  console.log('Examples:')
  console.log('  SPAWN_BRIDGE=claude run.sh compile --source qa-browser-test --run BCIN-2681')
  console.log('  SPAWN_BRIDGE=claude run.sh compile --source qa-plan-orchestrator --run BCED-4945')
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

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--source' && args[i + 1]) { source = args[++i] }
  else if (args[i] === '--run' && args[i + 1]) { runKey = args[++i] }
}

if (!source || !runKey) {
  console.error('Error: --source and --run are required')
  console.error('')
  usage()
  process.exit(1)
}

if (!JIRA_KEY_REGEX.test(runKey)) {
  console.error(`Error: invalid run key '${runKey}'. Expected Jira key format (e.g., BCIN-2681)`)
  process.exit(1)
}

const rawDir = join(knowledgeDir, 'raw')

console.log(`[compile] Synthesizing ${source}/${runKey} → wiki article...`)

const result = await compile(source, runKey, rawDir, knowledgeDir)

if (result.warnings && result.warnings.length > 0) {
  for (const w of result.warnings) {
    console.warn(`[compile] Warning: ${w}`)
  }
}

if (result.error) {
  console.error(`[compile] Error: ${result.error}`)
  if (result.retryCommand) {
    console.error(`[compile] Retry: ${result.retryCommand}`)
  }
  process.exit(1)
}

console.log(`[compile] Article written: ${result.articlePath.replace(knowledgeDir + '/', 'knowledge/')}`)
console.log('[compile] Status: draft — review before promoting to reviewed')
console.log('')
console.log('[compile] Next step: run reindex to update the catalog')
console.log('  bash skills/strategy-knowledge/scripts/run.sh reindex')
