#!/usr/bin/env node

import { resolve } from 'node:path'
import { runConfluenceSync } from '../confluence-sync/syncCommand.mjs'
import { loadSourceRegistry, resolveSource } from './sourceRegistry.mjs'

const usage = () => {
  console.log('Usage: run.sh sync-confluence [options]')
  console.log('')
  console.log('Options:')
  console.log('  --source <id>           Select a configured source')
  console.log('  --release <YY.MM>       Sync one configured release')
  console.log('  --feature <key>         Reprocess one feature')
  console.log('  --dry-run               Discover and report without mirror writes')
  console.log('  --report <json>         Write the machine-readable run report')
  console.log('  --resume <run-id>       Resume pending/running/prepared items')
  console.log('  --retry-failed <run-id> Retry only retryable failed items')
  console.log('  --show-config           Print the resolved source without network')
  console.log('')
  console.log('The source root page is read from config/confluence-sources.json.')
}

const VALUE_OPTIONS = Object.freeze({
  '--source': 'sourceId',
  '--release': 'release',
  '--feature': 'feature',
  '--config': 'configPath',
  '--fixture': 'fixtureDir',
  '--output': 'outputDir',
  '--report': 'reportPath',
  '--resume': 'resumeRunId',
  '--retry-failed': 'retryFailedRunId',
})

const resolvedPathFields = new Set(['configPath', 'fixtureDir', 'outputDir', 'reportPath'])

const parseArgs = args => args.reduce((state, arg, index) => {
  if (state.error || state.skipNext) return { ...state, skipNext: false }
  if (arg === '--show-config') return { ...state, showConfig: true }
  if (arg === '--dry-run') return { ...state, dryRun: true }
  if (arg === '--help' || arg === '-h') return { ...state, help: true }
  if (arg === '--root-page-id') {
    return { ...state, error: 'Error: root page IDs are config-owned; edit confluence-sources.json instead.' }
  }
  const field = VALUE_OPTIONS[arg]
  if (!field) return { ...state, error: `Error: unknown option "${arg}"` }
  const value = args[index + 1]
  if (!value || value.startsWith('--')) return { ...state, error: `Error: ${arg} requires a value` }
  return {
    ...state,
    [field]: resolvedPathFields.has(field) ? resolve(value) : value,
    skipNext: true,
  }
}, { showConfig: false, dryRun: false, help: false, skipNext: false, error: null })

const publicConfig = source => ({
  source_id: source.id,
  kind: source.kind,
  space_key: source.space_key,
  root_page_id: source.root_page_id,
  pilot_release: source.pilot_release,
  publish_policy: source.publish_policy,
  sync: source.sync,
})

const args = parseArgs(process.argv.slice(3))
if (args.error) {
  console.error(args.error)
  process.exit(1)
}
if (args.help) {
  usage()
  process.exit(0)
}

try {
  const registry = loadSourceRegistry(args.configPath)
  let source
  try {
    source = resolveSource(registry, args.sourceId)
  } catch (error) {
    throw Object.assign(error, { exitCode: 1 })
  }
  if (args.showConfig) {
    console.log(JSON.stringify(publicConfig(source), null, 2))
    process.exit(0)
  }
  if (args.resumeRunId && args.retryFailedRunId) {
    throw Object.assign(new Error('--resume and --retry-failed are mutually exclusive'), { exitCode: 1 })
  }
  const runId = args.resumeRunId ?? args.retryFailedRunId
  const mode = args.resumeRunId ? 'resume' : args.retryFailedRunId ? 'retry-failed' : undefined
  const result = await runConfluenceSync({ ...args, runId, mode })
  console.log(JSON.stringify(result.report, null, 2))
  process.exit(result.report.status === 'partial' ? 3 : 0)
} catch (error) {
  console.error(`Error: ${error.message}`)
  process.exit(error.exitCode ?? 3)
}
