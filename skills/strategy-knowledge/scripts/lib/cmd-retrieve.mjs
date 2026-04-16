#!/usr/bin/env node
// CLI command: retrieve
// Search the knowledge base by keyword query.

import { retrieve } from './wikiRetrieval.mjs'

function usage() {
  console.log('Usage: cmd-retrieve.mjs <knowledge-dir> --query <text> [options]')
  console.log('')
  console.log('Options:')
  console.log('  --query <text>        Search text (required)')
  console.log('  --limit <n>           Max results (default: 5)')
  console.log('  --type domain|operational   Filter by article type')
  console.log('  --json                Output as JSON instead of table')
  console.log('')
  console.log('Examples:')
  console.log('  run.sh retrieve --query "prompt import"')
  console.log('  run.sh retrieve --query "session timeout" --type operational --json')
}

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

const args = process.argv.slice(3)
let query = null
let limit = 5
let type = undefined
let jsonOutput = false

for (let i = 0; i < args.length; i++) {
  if (args[i] === '--query' && args[i + 1]) { query = args[++i] }
  else if (args[i] === '--limit' && args[i + 1]) { limit = parseInt(args[++i], 10) || 5 }
  else if (args[i] === '--type' && args[i + 1]) { type = args[++i] }
  else if (args[i] === '--json') { jsonOutput = true }
}

if (!query) {
  console.error('Error: --query is required')
  console.error('')
  usage()
  process.exit(1)
}

const result = await retrieve(knowledgeDir, query, { limit, type })

if (jsonOutput) {
  console.log(JSON.stringify({ articles: result.articles, warnings: result.warnings }, null, 2))
  process.exit(0)
}

if (result.warnings.length > 0) {
  for (const w of result.warnings) console.warn(`[retrieve] Warning: ${w}`)
}

if (result.articles.length === 0) {
  console.log('[retrieve] No articles found.')
  process.exit(0)
}

console.log(`[retrieve] ${result.articles.length} result${result.articles.length === 1 ? '' : 's'} for: ${query}`)
console.log('')

for (const article of result.articles) {
  const tags = article.tags.length > 0 ? `  [${article.tags.join(', ')}]` : ''
  console.log(`  ${article.title} (${article.type}, ${article.status})${tags}`)
  console.log(`    slug: ${article.slug}`)
}
