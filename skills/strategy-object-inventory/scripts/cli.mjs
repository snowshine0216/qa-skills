#!/usr/bin/env node
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { envIdFromUrl } from '../../../lib/env-id.mjs'
import { readFile } from 'node:fs/promises'
import { recordVerb, queryVerb, rebuildVerb, recordContentVerb } from './lib/verbs.mjs'
import { scanRoots, BrowserCaptureUnavailableError } from './lib/scanAdapter.mjs'
import { parseScanRows } from './lib/scanParser.mjs'
import { emptyInventory } from './lib/inventoryStore.mjs'
import { readInventory, updateInventory } from './lib/inventoryRepository.mjs'
import { mergeObjects } from './lib/inventoryMerge.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))

export function parseArgs(argv) {
  const [verb, ...rest] = argv
  const flags = {}
  const positionals = []
  const roots = []
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i]
    if (a === '--deep') flags.deep = true
    else if (a === '--root') roots.push(rest[++i])
    else if (a.startsWith('--')) flags[a.slice(2)] = rest[++i]
    else positionals.push(a)
  }
  return { verb, flags, roots, positionals }
}

function resolveRepoRoot() {
  return process.env.QA_SKILLS_REPO_ROOT
    ?? execSync(`git -C "${SCRIPT_DIR}" rev-parse --show-toplevel`, { encoding: 'utf8' }).trim()
}

function resolveEnvId(flags) {
  if (flags['env-id']) return flags['env-id']
  const url = process.env.QA_BI_DEFAULT_URL ?? process.env.QA_LIBRARY_DEFAULT_URL
  if (!url) throw new Error('cannot resolve env-id: pass --env-id or set QA_BI_DEFAULT_URL')
  return envIdFromUrl(url)
}

// The browser capture is long-running, so it runs strictly BETWEEN two short locked
// operations: a read for the scan roots, then an update that merges the parsed rows into a
// freshly reloaded aggregate. The pre-scan snapshot is never written back, so a record
// landing during the capture window survives. `capture` is injectable for tests.
export async function scanVerb({ repoRoot, envId, roots = [], deep = false, scannedAt, capture = scanRoots }) {
  const seed = emptyInventory({ id: envId })
  const before = await readInventory(repoRoot, envId, seed)
  const scanRootsList = roots.length ? roots.map((path) => ({ path, recursive: true })) : (before.scan_roots ?? [])
  const rawRows = await capture({ scanRoots: scanRootsList, deep })
  const parsed = parseScanRows(rawRows, { project: before.env?.project ?? null, scannedAt })
  await updateInventory(repoRoot, envId, seed, (inventory) => mergeObjects(inventory, parsed, { scannedAt }))
  return { scanned: parsed.length }
}

function usage() {
  return [
    'Usage: cli.mjs <verb> [flags]',
    '  query  --env-id X [--keywords k] [--type t] [--feature f] [--on-grid kind] [--limit n]',
    '  scan   [--env-id X] [--root path]... [--deep]',
    '  record --env-id X --json \'<inventory-object-json>\'',
    '  record-content --env-id X --definition <report-definition.json> [--name RPT_… --folder <path>]',
    '  rebuild --env-id X   (regenerate metadata.json from the shards after a hand edit or merge conflict)',
  ].join('\n')
}

async function main(argv) {
  const { verb, flags, roots, positionals } = parseArgs(argv)
  const repoRoot = resolveRepoRoot()
  const nowIso = new Date().toISOString()

  if (verb === 'query') {
    const envId = resolveEnvId(flags)
    const out = await queryVerb({ repoRoot, envId, filter: {
      keywords: flags.keywords, type: flags.type, feature: flags.feature, onGrid: flags['on-grid'],
      limit: flags.limit ? Number(flags.limit) : undefined,
    } })
    process.stdout.write(`${JSON.stringify(out, null, 2)}\n`)
    return 0
  }
  if (verb === 'record') {
    const envId = resolveEnvId(flags)
    await recordVerb({ repoRoot, envId, object: JSON.parse(flags.json), scannedAt: nowIso })
    return 0
  }
  if (verb === 'record-content') {
    const envId = resolveEnvId(flags)
    const definition = JSON.parse(await readFile(flags.definition, 'utf8'))
    const res = await recordContentVerb({ repoRoot, envId, definition, name: flags.name, folder: flags.folder,
      recordedAt: nowIso.slice(0, 10), scannedAt: nowIso })
    process.stdout.write(`${JSON.stringify(res)}\n`)
    return 0
  }
  if (verb === 'rebuild') {
    const envId = resolveEnvId(flags)
    const res = await rebuildVerb({ repoRoot, envId })
    process.stdout.write(`rebuilt metadata for env ${envId} from ${res.totalObjects} object(s)\n`)
    if (!res.metadataRecovered) {
      process.stdout.write('metadata.json was unreadable: env, scan_roots and last_scanned_at were reset — re-run scan to repopulate them\n')
    }
    if (res.quarantined.length > 0) {
      process.stdout.write(`quarantined stray entries: ${res.quarantined.join(', ')}\n`)
    }
    return 0
  }
  if (verb === 'scan') {
    const envId = resolveEnvId(flags)
    const res = await scanVerb({ repoRoot, envId, roots, deep: Boolean(flags.deep), scannedAt: nowIso })
    process.stdout.write(`scanned ${res.scanned} object(s) into env ${envId}\n`)
    return 0
  }
  process.stderr.write(`${usage()}\n`)
  return 2
}

if (isMainModule(import.meta.url)) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((err) => {
      if (err instanceof BrowserCaptureUnavailableError || err.code === 'BROWSER_CAPTURE_UNAVAILABLE') {
        process.stderr.write(`BROWSER_CAPTURE_UNAVAILABLE: ${err.message}\n`)
        process.exit(3)
      }
      process.stderr.write(`${err.message}\n`)
      process.exit(1)
    })
}
