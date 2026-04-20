// I/O module: keyword search over _catalog.json.
// Exported `retrieve` is the sole entry point used by lib/wiki-retrieval.mjs
// and by CLI commands. Writes retrieval telemetry to _retrieval.log.jsonl.
//
// Scoring (word-boundary matching — term must appear as a standalone word, not
// a substring, to count):
//   title match  → 3 pts (+ 1 pt from search_text overlap = 4 pts effective)
//   tag match    → 2 pts per term (tag compounds split on - _ whitespace,
//                  so "browser-automation" matches "browser" but NOT "browse")
//   search_text  → 1 pt per term (search_text embeds title, so title adds 4 pts effective)
// Empty query → all eligible articles are returned (score = 1 each).
//
// Catalog lifecycle:
//   missing  → lazy rebuild: buildCatalog() + writeCatalogAndIndex(); warns [catalog:rebuild-failed] on failure
//   present  → staleness check: rebuild in memory, compare content_hash; on drift rewrite disk copy;
//              stale:true + [catalog:stale] warning only if rewrite fails; [catalog:stale-check-failed]
//              if the check itself errors.
//   parse error → warns [catalog:parse-failed], returns empty articles

import { readFileSync, existsSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildCatalog } from './catalogBuilder.mjs'
import { writeCatalogAndIndex } from './catalogWriter.mjs'

/**
 * Search the knowledge catalog by keyword query.
 *
 * @param {string} knowledgeDir - Path to the knowledge/ root directory
 * @param {string} query        - Space-separated search terms
 * @param {{
 *   limit?: number,
 *   type?: string,
 *   includeDeprecated?: boolean,
 *   minScore?: number,
 * }} [opts]
 * @returns {Promise<{
 *   articles: Array<{ slug, title, type, tags, body, status, score: number, matchedTerms: string[] }>,
 *   rejectedArticles: Array<{ slug, title, score: number, matchedTerms: string[] }>,
 *   warnings: string[],
 *   stale: boolean,
 * }>}
 */
export async function retrieve(knowledgeDir, query, opts = {}) {
  const { limit = 5, type, includeDeprecated = false } = opts

  const catalogPath = join(knowledgeDir, '_catalog.json')

  let catalogBuiltFresh = false
  if (!existsSync(catalogPath)) {
    // Lazy rebuild: catalog missing (fresh install or gitignored).
    try {
      const { catalog: fresh } = await buildCatalog(knowledgeDir)
      writeCatalogAndIndex(knowledgeDir, fresh)
      catalogBuiltFresh = true
    } catch (err) {
      return {
        articles: [],
        rejectedArticles: [],
        warnings: [`[catalog:rebuild-failed] Could not build catalog: ${err.message}`],
        stale: false,
      }
    }
  }

  let catalog
  try {
    catalog = JSON.parse(readFileSync(catalogPath, 'utf-8'))
  } catch (err) {
    return {
      articles: [],
      rejectedArticles: [],
      warnings: [`[catalog:parse-failed] Failed to parse catalog: ${err.message}`],
      stale: false,
    }
  }

  // Staleness check: rebuild catalog and compare content_hash; on drift,
  // replace on disk and use fresh catalog for this query.
  // Skip if we just built the catalog above — it's guaranteed fresh.
  let stale = false
  const warnings = []
  if (!catalogBuiltFresh) {
    try {
      const { catalog: fresh } = await buildCatalog(knowledgeDir)
      if (fresh.content_hash !== catalog.content_hash) {
        try {
          writeCatalogAndIndex(knowledgeDir, fresh)
          catalog = fresh
        } catch (err) {
          stale = true
          warnings.push(`[catalog:stale] Catalog outdated and rewrite failed: ${err.message}`)
        }
      }
    } catch (err) {
      warnings.push(`[catalog:stale-check-failed] Could not verify freshness: ${err.message}`)
    }
  }

  const allEntries = catalog.entries || []

  // Filter by status and type
  const eligible = allEntries.filter(e => {
    if (!includeDeprecated && e.status === 'deprecated') return false
    if (type && e.type !== type) return false
    return true
  })

  // Score entries
  const queryTerms = String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)

  // Empty query: bypass minScore so callers always get results (empty query = "all eligible")
  const minScore = queryTerms.length === 0 ? 0 : (typeof opts.minScore === 'number' ? opts.minScore : 0)

  const scored = eligible.map(entry => {
    if (queryTerms.length === 0) {
      return { entry, score: 1, matchedTerms: [] }
    }
    const { score, matchedTerms } = scoreEntry(entry, queryTerms)
    return { entry, score, matchedTerms }
  }).filter(({ score }) => score > 0)

  scored.sort((a, b) => b.score - a.score)

  const retained = scored.filter(({ score }) => score >= minScore)
  const rejectedScored = scored.filter(({ score }) => score < minScore)

  const topEntries = retained.slice(0, limit)

  // Load article bodies
  const articles = topEntries.map(({ entry, score, matchedTerms }) => {
    let body = ''
    try {
      body = readFileSync(join(knowledgeDir, entry.body_path), 'utf-8')
    } catch {
      // Non-fatal — return empty body
    }
    return {
      slug: entry.slug,
      title: entry.title,
      type: entry.type,
      tags: Array.isArray(entry.tags) ? entry.tags : [],
      body,
      status: entry.status,
      score,
      matchedTerms,
    }
  })

  const rejectedArticles = rejectedScored.map(({ entry, score, matchedTerms }) => ({
    slug: entry.slug,
    title: entry.title,
    score,
    matchedTerms,
  }))

  // Write telemetry (non-fatal)
  writeTelemetry(knowledgeDir, query, articles.length, type)

  return { articles, rejectedArticles, warnings, stale }
}

// --- Internal helpers ---

// Escape a user-supplied query term for use inside a RegExp.
function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Build a set of matchable tokens from an article's tags:
//   - the full tag itself (e.g. "browser-automation")
//   - each component after splitting on -, _, or whitespace (e.g. "browser", "automation")
// A query term matches only by exact equality against one of these tokens — this
// prevents substring matches where "browse" would incidentally hit "browser-automation".
function tagTokenSet(tags) {
  const tokens = new Set()
  for (const raw of tags || []) {
    const t = String(raw).toLowerCase()
    if (!t) continue
    tokens.add(t)
    for (const part of t.split(/[-_\s]+/)) if (part) tokens.add(part)
  }
  return tokens
}

/**
 * Score a catalog entry against a list of query terms using word-boundary matching.
 * Higher weight for title > tags > full search_text.
 *
 * A term matches title/search_text only when it appears as a standalone word
 * (bounded by non-word characters or string edges). A term matches tags only
 * when it equals the full tag OR one of its hyphen-split components.
 *
 * @param {{ title: string, tags: string[], search_text: string }} entry
 * @param {string[]} terms
 * @returns {{ score: number, matchedTerms: string[] }}
 */
function scoreEntry(entry, terms) {
  const title = String(entry.title || '').toLowerCase()
  const searchText = String(entry.search_text || '').toLowerCase()
  const tagTokens = tagTokenSet(entry.tags)

  let score = 0
  const matched = new Set()
  for (const term of terms) {
    const wordRe = new RegExp(`\\b${escapeRegex(term)}\\b`, 'i')
    if (wordRe.test(title)) { score += 3; matched.add(term) }
    if (tagTokens.has(term)) { score += 2; matched.add(term) }
    if (wordRe.test(searchText)) { score += 1; matched.add(term) }
  }
  return { score, matchedTerms: [...matched] }
}

/**
 * Append a retrieval event to _retrieval.log.jsonl. Non-fatal.
 */
function writeTelemetry(knowledgeDir, query, resultCount, type) {
  try {
    const entry = JSON.stringify({
      query,
      result_count: resultCount,
      timestamp: new Date().toISOString(),
      type: type || null,
    })
    appendFileSync(join(knowledgeDir, '_retrieval.log.jsonl'), entry + '\n')
  } catch {
    // Silently ignore telemetry failures
  }
}
