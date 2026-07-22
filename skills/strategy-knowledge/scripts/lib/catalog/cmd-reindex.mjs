#!/usr/bin/env node
// CLI command: reindex
// Rebuilds _catalog.json and _index.md from articles in knowledge/{domain,operational,cross_functional}/.

import { buildCatalog } from './catalogBuilder.mjs'
import { writeCatalogAndIndex } from './catalogWriter.mjs'

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help')) {
  console.log('Usage: cmd-reindex.mjs <knowledge-dir>')
  process.exit(process.argv.includes('--help') ? 0 : 1)
}

const { catalog, warnings } = await buildCatalog(knowledgeDir)

try {
  writeCatalogAndIndex(knowledgeDir, catalog)
} catch (err) {
  console.error(`Error writing derived artifacts (_catalog.json and _index.md): ${err.message}`)
  process.exit(1)
}

// Print summary
const domainCount = catalog.entries.filter(e => e.type === 'domain').length
const opCount = catalog.entries.filter(e => e.type === 'operational').length
const xfCount = catalog.entries.filter(e => e.type === 'cross_functional').length
const total = catalog.entries.length

console.log(`Indexed ${total} articles (${domainCount} domain, ${opCount} operational, ${xfCount} cross_functional).${warnings.length > 0 ? ` ${warnings.length} warnings.` : ''}`)

for (const w of warnings) {
  console.warn(`  Warning: ${w}`)
}
