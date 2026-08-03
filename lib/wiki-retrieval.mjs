// Shared facade: wiki knowledge retrieval for all consumer skills.
// Wraps wikiRetrieval.retrieve() with status field, category-tagged warnings,
// and graceful degradation when the strategy-knowledge module is unavailable.
//
// Status values:
//   'ok'          — articles found (or query matched catalog, even if 0 results)
//   'degraded'    — catalog stale or partial results
//   'unavailable' — knowledge dir absent, catalog missing, or module import failure

import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { existsSync } from 'node:fs'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

/**
 * Load relevant knowledge articles for one or more query texts.
 *
 * @param {{
 *   knowledgeDir?: string,
 *   queryTexts: (string|null|undefined)[],
 *   limit?: number,
 *   type?: string,
 *   excludeType?: string,
 *   includeDeprecated?: boolean,
 *   minScore?: number,
 *   keywords?: string | string[] | Set<string>,
 *   minOverlap?: number,
 *   includeUniversal?: boolean,
 *   featureId?: string,
 *   querySources?: Array<{source: string, text: string}>,
 *   productionOnly?: boolean,
 *   asOf?: string,
 *   facets?: Record<string, string|string[]>,
 *   sourceSnapshotId?: string,
 *   knowledgeSnapshotId?: string,
 *   excludeFeatureKeys?: string[],
 * }} opts
 * @returns {Promise<{
 *   articles: Array<{slug: string, title: string, type: string, tags: string[], body: string, status: string, score: number|null, matchedTerms: string[]}>,
 *   rejectedArticles: Array<{slug: string, title: string, score: number, matchedTerms: string[]}>,
 *   warnings: string[],
 *   status: 'ok' | 'degraded' | 'unavailable',
 * }>}
 */
export async function loadRelevantKnowledge(opts = {}) {
  const {
    knowledgeDir,
    queryTexts = [],
    limit = 10,
    type,
    excludeType,
    includeDeprecated = false,
    minScore,
    keywords,
    minOverlap,
    includeUniversal = false,
    featureId,
    querySources,
    productionOnly = false,
    asOf,
    facets,
    sourceSnapshotId,
    knowledgeSnapshotId,
    excludeFeatureKeys,
  } = opts

  const resolvedDir = _resolveKnowledgeDir(knowledgeDir)

  // Check knowledge dir exists before attempting import
  if (!resolvedDir || !existsSync(resolvedDir)) {
    return {
      articles: [],
      rejectedArticles: [],
      warnings: [`[catalog:missing] Knowledge directory not found: ${resolvedDir || '(unresolved)'}. Run: bash skills/strategy-knowledge/scripts/run.sh reindex`],
      status: 'unavailable',
    }
  }

  // Import wikiRetrieval — graceful degradation if the strategy-knowledge module itself
  // is not installed. Discriminate: only swallow ERR_MODULE_NOT_FOUND for the direct
  // import target; rethrow if a transitive dependency inside strategy-knowledge is missing
  // (that indicates a broken install, not an absent optional module).
  let retrieve
  const WIKI_RETRIEVAL_SPECIFIER = '../skills/strategy-knowledge/scripts/lib/retrieval/wikiRetrieval.mjs'
  try {
    const mod = await import(WIKI_RETRIEVAL_SPECIFIER)
    retrieve = mod.retrieve
  } catch (err) {
    if (err.code === 'ERR_MODULE_NOT_FOUND' && err.message && err.message.includes('wikiRetrieval')) {
      return {
        articles: [],
        rejectedArticles: [],
        warnings: [`[catalog:missing] strategy-knowledge module not available. Run: bash skills/strategy-knowledge/scripts/run.sh reindex`],
        status: 'unavailable',
      }
    }
    // Any other error (syntax, reference, missing transitive dep) — real bug, rethrow
    throw err
  }

  // Join query texts (filter falsy values)
  const query = queryTexts.filter(Boolean).join(' ')

  // Delegate to retrieve()
  let rawResult
  try {
    rawResult = await retrieve(resolvedDir, query, {
      limit,
      type,
      excludeType,
      includeDeprecated,
      minScore,
      keywords,
      minOverlap,
      includeUniversal,
      featureId,
      querySources,
      productionOnly,
      asOf,
      facets,
      sourceSnapshotId,
      knowledgeSnapshotId,
      excludeFeatureKeys,
    })
  } catch (err) {
    return {
      articles: [],
      rejectedArticles: [],
      warnings: [`[catalog:missing] Retrieval failed: ${err.message}`],
      status: 'unavailable',
    }
  }

  // Map articles to defined shape
  const articles = (rawResult.articles || []).map(a => ({
    slug: a.slug,
    title: a.title,
    type: a.type,
    tags: a.tags,
    body: a.body,
    status: a.status,
    score: a.score ?? null,
    matchedTerms: a.matchedTerms ?? [],
    scoreAdjustments: a.scoreAdjustments ?? [],
    ...explanationFields(a),
  }))
  const rejectedArticles = (rawResult.rejectedArticles || []).map(r => ({
    slug: r.slug,
    title: r.title,
    score: r.score,
    matchedTerms: r.matchedTerms,
    scoreAdjustments: r.scoreAdjustments ?? [],
    reason: r.reason,
    ...explanationFields(r),
  }))

  // Derive status
  let status = 'ok'
  if (rawResult.stale) {
    status = 'degraded'
  }
  // If catalog is missing (articles=[] and warnings include [catalog:missing]), set unavailable
  const warnings = rawResult.warnings || []
  if (warnings.some(w =>
    w.includes('[catalog:missing]') ||
    w.includes('[catalog:rebuild-failed]') ||
    w.includes('[catalog:parse-failed]')
  )) {
    status = 'unavailable'
  }

  return { articles, rejectedArticles, warnings, status }
}

function explanationFields(row) {
  return Object.fromEntries([
    'weightedScore', 'distinctMatchedTerms', 'coverageRatio', 'documentFrequency',
    'scoreContributions', 'exactKeyBonus', 'exactPhraseBonus', 'exactPhrase',
    'acceptanceGate', 'rejectionReason', 'querySources',
  ].filter((key) => row[key] !== undefined).map((key) => [key, row[key]]))
}

// --- Internal helpers ---

/**
 * Resolve the knowledge directory path.
 * Priority: explicit opt > KNOWLEDGE_DIR env var > auto-discovery relative to this file.
 */
function _resolveKnowledgeDir(explicit) {
  if (explicit) return resolve(explicit)

  if (process.env.KNOWLEDGE_DIR) {
    return resolve(process.env.KNOWLEDGE_DIR)
  }

  // Auto-discover: this file is lib/wiki-retrieval.mjs, knowledge/ is at repo root
  const repoRoot = resolve(__dirname, '..')
  return join(repoRoot, 'knowledge')
}
