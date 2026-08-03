// I/O module: keyword search over _catalog.json.
// Query, token-bag, and combined modes; scoring is title→3, tag→2, search_text→1.
// Catalog lifecycle: missing→lazy rebuild; present→staleness check; parse error→empty+warn. XF scoring lives in xfReservoirFilter.mjs.

import { readFileSync, existsSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildCatalog } from '../catalog/catalogBuilder.mjs'
import { writeCatalogAndIndex } from '../catalog/catalogWriter.mjs'
import { tokenize } from './tokenBagOverlap.mjs'
import { filterByTokenBag, buildScoredEntries } from '../xf-reservoir/xfReservoirFilter.mjs'
import { applySameFeaturePenalty, filterSubstantiveTerms, rankExplainableEntries, scoreEntry } from './wikiScore.mjs'
import { projectRejectedWikiRow, projectRetainedWikiRow } from './wikiResultProjection.mjs'

/**
 * Search the knowledge catalog by keyword query.
 *
 * When opts.keywords is provided, retrieval uses the deterministic token-bag pipeline
 * (see ADR-0002). The query and keywords modes are composable — both can be set at once.
 *
 * @param {string} knowledgeDir - Path to the knowledge/ root directory
 * @param {string} query        - Space-separated search terms
 * @param {{
 *   limit?: number,
 *   type?: string,
 *   excludeType?: string,
 *   includeDeprecated?: boolean,
 *   minScore?: number,
 *   keywords?: string | string[] | Set<string>,
 *   minOverlap?: number,
 *   includeUniversal?: boolean,
 *   featureId?: string,
 * }} [opts]
 * @returns {Promise<{
 *   articles: Array<{ slug, title, type, tags, body, status, score: number, matchedTerms: string[] }>,
 *   rejectedArticles: Array<{ slug, title, score: number, matchedTerms: string[] }>,
 *   warnings: string[],
 *   stale: boolean,
 * }>}
 */
export async function retrieve(knowledgeDir, query, opts = {}) {
  const { limit = 5, type, excludeType, includeDeprecated = false, includeUniversal = false } = opts

  // AC-WR-1: opts.keywords may be string | string[] | Set<string>; coerce via tokenize().
  const keywordTokens = opts.keywords != null ? tokenize(opts.keywords) : new Set()
  const minOverlap = (typeof opts.minOverlap === 'number' && opts.minOverlap >= 0)
    ? Math.floor(opts.minOverlap)
    : 0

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
  const productionStatuses = new Set(['reviewed', 'published', 'approved'])
  const asOfTime = opts.asOf ? Date.parse(opts.asOf) : Date.now()
  const availableBy = entry => {
    if (!entry.available_at) return true
    const timestamp = Date.parse(entry.available_at)
    return Number.isFinite(timestamp) && timestamp <= asOfTime
  }
  const matchesFacets = entry => Object.entries(opts.facets ?? {}).every(([field, requested]) => {
    const required = Array.isArray(requested) ? requested : [requested]
    const actual = new Set(entry.facets?.[field] ?? [])
    return required.every(value => actual.has(value))
  })

  // Filter by status and type
  const eligible = allEntries.filter(e => {
    if (opts.productionOnly && !productionStatuses.has(e.status)) return false
    if (!availableBy(e) || !matchesFacets(e)) return false
    if (!includeDeprecated && e.status === 'deprecated') return false
    if (type && e.type !== type) return false
    if (excludeType && e.type === excludeType) return false
    return true
  })

  // AC-WR-3, AC-WR-4: token-bag filter branch. Active when keywords were provided
  // OR includeUniversal was set (universal-only mode per AC-CR-9).
  const useTokenBag = keywordTokens.size > 0 || includeUniversal
  let tokenBagSurvivors = null
  if (useTokenBag) {
    tokenBagSurvivors = filterByTokenBag(eligible, {
      keywords: keywordTokens,
      minOverlap,
      includeUniversal,
    })
  }

  // Score entries (three modes: query, keywords, query+keywords) — logic in xfReservoirFilter.mjs
  const queryProvided = String(query || '').trim().length > 0
  const queryTerms = filterSubstantiveTerms(String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean))
  const hasQuery = queryTerms.length > 0
  const minScore = !hasQuery ? 0 : (typeof opts.minScore === 'number' ? opts.minScore : 0)

  const built = buildScoredEntries(
    eligible, queryTerms, tokenBagSurvivors, useTokenBag, scoreEntry
  )
  const baseScored = queryProvided && !hasQuery && !useTokenBag
    ? eligible.map((entry) => ({ entry, score: 0, matchedTerms: [] }))
    : built.scored
  const explainable = Array.isArray(opts.querySources) && opts.querySources.length > 0
  const scored = explainable
    ? rankExplainableEntries(tokenBagSurvivors ?? eligible, opts.querySources, { featureId: opts.featureId })
    : baseScored.map((row) => applySameFeaturePenalty(row, opts.featureId))
  const { mode } = built

  scored.sort((a, b) => b.score - a.score)

  const retained = scored.filter((row) => (
    (!queryProvided || row.score > 0)
    && row.score >= minScore
    && (!explainable || row.acceptanceGate.accepted)
  ))
  const rejectedScored = scored.filter((row) => !retained.includes(row))

  const topEntries = retained.slice(0, limit)

  // Load article bodies
  const articles = topEntries.map((row) => {
    const { entry, score, matchedTerms, scoreAdjustments = [] } = row
    let body = ''
    try {
      body = readFileSync(join(knowledgeDir, entry.body_path), 'utf-8')
    } catch {
      // Non-fatal — return empty body
    }
    return projectRetainedWikiRow({ ...row, score, matchedTerms, scoreAdjustments }, body)
  })

  const rejectedArticles = rejectedScored.map(projectRejectedWikiRow)

  // Write telemetry (non-fatal)
  writeTelemetry(knowledgeDir, query, articles.length, type, mode)

  return { articles, rejectedArticles, warnings, stale }
}

/**
 * Append a retrieval event to _retrieval.log.jsonl. Non-fatal.
 */
function writeTelemetry(knowledgeDir, query, resultCount, type, mode) {
  try {
    const entry = JSON.stringify({
      query,
      result_count: resultCount,
      timestamp: new Date().toISOString(),
      type: type || null,
      mode: mode || 'query',
    })
    appendFileSync(join(knowledgeDir, '_retrieval.log.jsonl'), entry + '\n')
  } catch {
    // Silently ignore telemetry failures
  }
}
