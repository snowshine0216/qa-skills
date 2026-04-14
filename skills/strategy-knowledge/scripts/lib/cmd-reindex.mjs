#!/usr/bin/env node
// CLI command: reindex
// Rebuilds _catalog.json and _index.md from articles in knowledge/domain/ and knowledge/operational/.

import { writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { buildCatalog } from './catalogBuilder.mjs'
import { renderIndex } from './indexRenderer.mjs'

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help')) {
  console.log('Usage: cmd-reindex.mjs <knowledge-dir>')
  process.exit(process.argv.includes('--help') ? 0 : 1)
}

const { catalog, warnings } = await buildCatalog(knowledgeDir)

// Atomic write: catalog
const catalogPath = join(knowledgeDir, '_catalog.json')
const tmpCatalog = catalogPath + '.tmp'
try {
  writeFileSync(tmpCatalog, JSON.stringify(catalog, null, 2) + '\n')
  renameSync(tmpCatalog, catalogPath)
} catch (err) {
  console.error(`Error writing catalog: ${err.message}`)
  process.exit(1)
}

// Atomic write: index
const indexPath = join(knowledgeDir, '_index.md')
const tmpIndex = indexPath + '.tmp'
try {
  writeFileSync(tmpIndex, renderIndex(catalog))
  renameSync(tmpIndex, indexPath)
} catch (err) {
  console.error(`Error writing index: ${err.message}`)
  process.exit(1)
}

// Print summary
const domainCount = catalog.entries.filter(e => e.type === 'domain').length
const opCount = catalog.entries.filter(e => e.type === 'operational').length
const total = catalog.entries.length

console.log(`Indexed ${total} articles (${domainCount} domain, ${opCount} operational).${warnings.length > 0 ? ` ${warnings.length} warnings.` : ''}`)

for (const w of warnings) {
  console.warn(`  Warning: ${w}`)
}
