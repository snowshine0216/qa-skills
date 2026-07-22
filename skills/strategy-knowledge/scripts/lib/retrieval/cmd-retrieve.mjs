#!/usr/bin/env node
// CLI command: retrieve
// Search the knowledge base by keyword query or token-bag (ADR-0002).

import { retrieve } from './wikiRetrieval.mjs'
import { ARTICLE_TYPES, isValidArticleType } from '../article-schema/articleFrontmatter.mjs'
import { expectValue, RequiredValueError } from '../cli-argparse/expectValue.mjs'

function usage() {
  console.log('Usage: cmd-retrieve.mjs <knowledge-dir> [--query <text>] [--keywords <bag>] [options]')
  console.log('')
  console.log('Inputs (at least one required):')
  console.log('  --query <text>            Search text (legacy mode — keyword ranking over title/tags/body)')
  console.log('  --keywords "<bag>"        Token-bag mode — match against frontmatter applies_to_keywords (ADR-0002)')
  console.log('')
  console.log('Options:')
  console.log('  --limit <n>               Max results (default: 5)')
  console.log('  --type <type>             Filter by article type: domain | operational | cross_functional')
  console.log('  --exclude-type <type>     Exclude a type (e.g., to drop cross_functional from Phase 0)')
  console.log('  --min-overlap <N>         Token-bag overlap floor (non-negative integer; default 1).')
  console.log('                            Per-article minimum_keyword_overlap is a stricter floor when set.')
  console.log('                            Tokens are atomic (split on non-alphanumeric per ADR-0002),')
  console.log('                            so "personal-view" counts as 2 tokens (personal, view), not 1.')
  console.log('  --include-universal       Include universal-tier articles (applies_to_keywords: []).')
  console.log('                            REQUIRES --type cross_functional; rejected (exit 2) otherwise.')
  console.log('  --json                    Output as JSON instead of table')
  console.log('')
  console.log('Either --query or --keywords must be provided (or --type cross_functional --include-universal).')
  console.log('')
  console.log('Examples:')
  console.log('  run.sh retrieve --query "prompt import"')
  console.log('  run.sh retrieve --query "session timeout" --type operational --json')
  console.log('  run.sh retrieve --type cross_functional --keywords "personal-view dark-mode" --min-overlap 2 --include-universal --json')
}

const knowledgeDir = process.argv[2]

if (!knowledgeDir || process.argv.includes('--help') || process.argv.includes('-h')) {
  usage()
  process.exit(process.argv.includes('--help') || process.argv.includes('-h') ? 0 : 1)
}

const args = process.argv.slice(3)
let query = null
let limitRaw = null
let limit = 5
let type = undefined
let excludeType = undefined
let keywords = null
let minOverlapRaw = null
let includeUniversal = false
let jsonOutput = false

try {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--query') { const r = expectValue(args, i, '--query'); query = r.value; i = r.nextIndex }
    else if (args[i] === '--limit') { const r = expectValue(args, i, '--limit'); limitRaw = r.value; i = r.nextIndex }
    else if (args[i] === '--type') { const r = expectValue(args, i, '--type'); type = r.value; i = r.nextIndex }
    else if (args[i] === '--exclude-type') { const r = expectValue(args, i, '--exclude-type'); excludeType = r.value; i = r.nextIndex }
    else if (args[i] === '--keywords') { const r = expectValue(args, i, '--keywords'); keywords = r.value; i = r.nextIndex }
    else if (args[i] === '--min-overlap') { const r = expectValue(args, i, '--min-overlap'); minOverlapRaw = r.value; i = r.nextIndex }
    else if (args[i] === '--include-universal') { includeUniversal = true }
    else if (args[i] === '--json') { jsonOutput = true }
  }
} catch (err) {
  if (err instanceof RequiredValueError) {
    console.error(err.message)
    process.exit(err.exitCode)
  }
  throw err
}

// AC-CR-3: --type enum validation
if (type !== undefined && !isValidArticleType(type)) {
  console.error(`Error: --type must be one of ${ARTICLE_TYPES.join(', ')}`)
  process.exit(2)
}

// AC-CR-4: --exclude-type enum validation + collision check
if (excludeType !== undefined && !isValidArticleType(excludeType)) {
  console.error(`Error: --exclude-type must be one of ${ARTICLE_TYPES.join(', ')}`)
  process.exit(2)
}
if (type !== undefined && excludeType !== undefined && type === excludeType) {
  console.error(`Error: --type and --exclude-type cannot both be '${type}'`)
  process.exit(2)
}

// AC-I-1: --include-universal requires --type cross_functional
if (includeUniversal && type !== 'cross_functional') {
  console.error('Error: --include-universal requires --type cross_functional')
  process.exit(2)
}

// AC-CR-5: --min-overlap parsing — non-negative integer
let minOverlap
if (minOverlapRaw !== null) {
  const n = parseInt(minOverlapRaw, 10)
  if (!Number.isFinite(n) || n < 0 || String(n) !== String(minOverlapRaw).trim()) {
    console.error('Error: --min-overlap must be a non-negative integer')
    process.exit(2)
  }
  minOverlap = n
} else {
  // AC-CR-6 (per OQ-1 decision in plan §0): always default to 1. Callers (QPO item 004) pass
  // --min-overlap 2 explicitly for the XF reservoir case per source spec §6.2.
  minOverlap = 1
}

// AC-J-1: --limit parsing — non-negative integer. Mirrors --min-overlap.
if (limitRaw !== null) {
  const n = parseInt(limitRaw, 10)
  if (!Number.isFinite(n) || n < 0 || String(n) !== String(limitRaw).trim()) {
    console.error('Error: --limit must be a non-negative integer')
    process.exit(2)
  }
  limit = n
}

// AC-CR-9: multi-input gate. At least one of --query, --keywords, or (--type cross_functional + --include-universal) is required.
const hasUniversalOnlyMode = includeUniversal && type === 'cross_functional'
if (query === null && keywords === null && !hasUniversalOnlyMode) {
  console.error('Error: at least one of --query or --keywords (or --include-universal with --type cross_functional) is required')
  console.error('')
  usage()
  process.exit(2)
}

const result = await retrieve(knowledgeDir, query || '', {
  limit,
  type,
  excludeType,
  keywords,
  minOverlap,
  includeUniversal,
})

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

const queryLabel = query || keywords || '(keywords)'
console.log(`[retrieve] ${result.articles.length} result${result.articles.length === 1 ? '' : 's'} for: ${queryLabel}`)
console.log('')

for (const article of result.articles) {
  const tags = article.tags.length > 0 ? `  [${article.tags.join(', ')}]` : ''
  console.log(`  ${article.title} (${article.type}, ${article.status})${tags}`)
  console.log(`    slug: ${article.slug}`)
}
