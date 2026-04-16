#!/usr/bin/env node
// CLI command: list
// List all articles in the knowledge base. Reads from _catalog.json.
// Supports filtering by --type and --tag.

import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

function usage() {
  console.log('Usage: cmd-list.mjs <knowledge-dir> [options]')
  console.log('')
  console.log('Options:')
  console.log('  --type domain|operational   Filter by article type')
  console.log('  --tag <tag>                 Filter by tag')
  console.log('  --status <status>           Filter by status (default: all)')
}

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

const args = process.argv.slice(3)
let typeFilter = null
let tagFilter = null
let statusFilter = null

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--type' && args[i + 1]) { typeFilter = args[++i] }
  else if (args[i] === '--tag' && args[i + 1]) { tagFilter = args[++i] }
  else if (args[i] === '--status' && args[i + 1]) { statusFilter = args[++i] }
}

const catalogPath = join(knowledgeDir, '_catalog.json')

if (!existsSync(catalogPath)) {
  console.error('[list] Catalog not found. Run: bash skills/strategy-knowledge/scripts/run.sh reindex')
  process.exit(1)
}

let catalog
try {
  catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
} catch (err) {
  console.error(`[list] Failed to parse catalog: ${err.message}`)
  process.exit(1)
}

let entries = catalog.entries || []

if (typeFilter) {
  entries = entries.filter(e => e.type === typeFilter)
}
if (tagFilter) {
  entries = entries.filter(e => Array.isArray(e.tags) && e.tags.includes(tagFilter))
}
if (statusFilter) {
  entries = entries.filter(e => e.status === statusFilter)
}

console.log(`${entries.length} articles${typeFilter ? ` (type: ${typeFilter})` : ''}${tagFilter ? ` (tag: ${tagFilter})` : ''}`)

if (entries.length === 0) {
  process.exit(0)
}

console.log('')
for (const e of entries) {
  const tags = Array.isArray(e.tags) && e.tags.length > 0 ? `  [${e.tags.join(', ')}]` : ''
  console.log(`  ${e.title} (${e.type}, ${e.status})${tags}`)
  console.log(`    slug: ${e.slug}`)
}
