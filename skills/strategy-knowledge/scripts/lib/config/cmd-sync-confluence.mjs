#!/usr/bin/env node

import { loadSourceRegistry, resolveSource } from './sourceRegistry.mjs'

const usage = () => {
  console.log('Usage: run.sh sync-confluence [--source <source-id>] [--show-config]')
  console.log('')
  console.log('The source root page is read from config/confluence-sources.json.')
}

const parseArgs = args => args.reduce((state, arg, index) => {
  if (state.error || state.skipNext) return { ...state, skipNext: false }
  if (arg === '--show-config') return { ...state, showConfig: true }
  if (arg === '--help' || arg === '-h') return { ...state, help: true }
  if (arg === '--root-page-id') {
    return { ...state, error: 'Error: root page IDs are config-owned; edit confluence-sources.json instead.' }
  }
  if (arg === '--source') {
    const value = args[index + 1]
    return value && !value.startsWith('--')
      ? { ...state, sourceId: value, skipNext: true }
      : { ...state, error: 'Error: --source requires a value' }
  }
  return { ...state, error: `Error: unknown option "${arg}"` }
}, { showConfig: false, help: false, sourceId: undefined, skipNext: false, error: null })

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
  const source = resolveSource(loadSourceRegistry(), args.sourceId)
  if (args.showConfig) {
    console.log(JSON.stringify(publicConfig(source), null, 2))
    process.exit(0)
  }
  console.error('Error: sync execution is introduced in Stage 1; use --show-config to inspect Stage 0 configuration.')
  process.exit(1)
} catch (error) {
  console.error(`Error: ${error.message}`)
  process.exit(1)
}
