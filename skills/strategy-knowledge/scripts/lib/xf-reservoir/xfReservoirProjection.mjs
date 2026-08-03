// Pure module: projects retrieved cross_functional articles into auditor-ready
// reservoir entries. Uses the shared xfArticleFrontmatter helper so catalog
// build and projection cannot drift. No fs, no env, no time, no LLM.

import {
  parseXfArticleBody,
  normalizeAppliesToKeywords,
  normalizeTargetCategory,
} from './xfArticleFrontmatter.mjs'

const ACCEPTED_TIERS = new Set(['universal', 'domain_tagged', 'core', 'edge'])

/**
 * Project one retrieval article into an auditor reservoir entry.
 *
 * @param {{
 *   slug: string, title?: string, type?: string, tags?: string[],
 *   body: string, status?: string, score?: number|null, matchedTerms?: string[],
 * }} article
 * @returns {{ entry: object|null, error: string|null }}
 */
export function projectXfReservoirArticle(article) {
  if (!article || typeof article !== 'object') {
    return { entry: null, error: 'article is required' }
  }
  if (!article.slug) {
    return { entry: null, error: 'slug is required from retrieval metadata' }
  }
  const { frontmatter } = parseXfArticleBody(article.body || '')
  const fm = frontmatter || {}

  const pattern_id = fm.pattern_id
  if (!pattern_id || typeof pattern_id !== 'string') {
    return { entry: null, error: `${article.slug}: pattern_id is required and must be a non-empty string` }
  }
  const title = fm.title || article.title
  if (!title) {
    return { entry: null, error: `${article.slug}: title is required` }
  }

  const kw = normalizeAppliesToKeywords(fm)
  if (kw.error) {
    return { entry: null, error: `${article.slug}: ${kw.error}` }
  }

  const tc = normalizeTargetCategory(fm.target_category)
  if (tc.error) {
    return { entry: null, error: `${article.slug}: ${tc.error}` }
  }
  const target_category = tc.value

  // tier resolution
  const rawTier = typeof fm.tier === 'string' && fm.tier !== '' ? fm.tier : null
  let tier
  if (rawTier && ACCEPTED_TIERS.has(rawTier)) {
    tier = rawTier
  } else if (rawTier) {
    return { entry: null, error: `${article.slug}: unknown tier ${rawTier}` }
  } else {
    tier = kw.keywords.length === 0 ? 'universal' : 'domain_tagged'
  }
  if (tier === 'universal' && kw.keywords.length !== 0) {
    return { entry: null, error: `${article.slug}: tier 'universal' requires empty applies_to_keywords` }
  }

  // minimum_keyword_overlap: explicit > tier default
  let minimum_keyword_overlap
  if ('minimum_keyword_overlap' in fm) {
    const n = Number(fm.minimum_keyword_overlap)
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) {
      return { entry: null, error: `${article.slug}: minimum_keyword_overlap must be a non-negative integer` }
    }
    minimum_keyword_overlap = n
  } else {
    minimum_keyword_overlap = tier === 'universal' ? 0 : 2
  }

  // applies_when — required; coerce scalar to array
  const applies_when = coerceStringArray(fm.applies_when)
  if (applies_when === null || applies_when.length === 0) {
    return { entry: null, error: `${article.slug}: applies_when is required` }
  }
  const applies_when_logic = (fm.applies_when_logic === 'all' || fm.applies_when_logic === 'any')
    ? fm.applies_when_logic
    : 'any'

  // skip_if — optional; default empty array; coerce scalar
  const skip_if = coerceStringArray(fm.skip_if) || []

  // placeholders — default empty array
  const placeholders = Array.isArray(fm.placeholders) ? fm.placeholders.map(String) : []

  const isCrossCut = target_category === 'cross-cut AC'

  // scenario_template — required unless cross-cut AC
  let scenario_template = null
  if (!isCrossCut) {
    if (!fm.scenario_template || typeof fm.scenario_template !== 'string') {
      return { entry: null, error: `${article.slug}: scenario_template is required when target_category is not 'cross-cut AC'` }
    }
    scenario_template = fm.scenario_template
  }

  // acceptance_invariants — required non-empty for cross-cut AC (checked before applies_to_scenarios
  // so this error surfaces first when both are missing/empty)
  // operation_class — optional; default empty array; coerce scalar
  const operation_class = coerceStringArray(fm.operation_class) || []

  const acceptance_invariants = coerceStringArray(fm.acceptance_invariants) || []
  if (isCrossCut && acceptance_invariants.length === 0) {
    return { entry: null, error: `${article.slug}: acceptance_invariants must be a non-empty array when target_category is 'cross-cut AC'` }
  }

  // applies_to_scenarios — required when cross-cut AC; null otherwise
  let applies_to_scenarios = null
  if (isCrossCut) {
    if (fm.applies_to_scenarios == null) {
      return { entry: null, error: `${article.slug}: applies_to_scenarios is required when target_category is 'cross-cut AC'` }
    }
    applies_to_scenarios = fm.applies_to_scenarios
  }

  const status = fm.status || article.status || 'draft'
  const priority_hint = fm.priority_hint || 'P2'

  const body = typeof article.body === 'string' ? article.body : ''

  return {
    entry: {
      slug: article.slug,
      pattern_id,
      title: String(title),
      status,
      tier,
      applies_to_keywords: kw.keywords,
      ...(Array.isArray(fm.applies_to_feature_keywords) ? { applies_to_feature_keywords: fm.applies_to_feature_keywords.map(String) } : {}),
      ...(Array.isArray(fm.applies_to_scenario_keywords) ? { applies_to_scenario_keywords: fm.applies_to_scenario_keywords.map(String) } : {}),
      minimum_keyword_overlap,
      applies_when,
      applies_when_logic,
      skip_if,
      target_category,
      placeholders,
      scenario_template,
      applies_to_scenarios,
      acceptance_invariants,
      operation_class,
      priority_hint,
      source_feature: fm.source_feature || null,
      source_artifacts: Array.isArray(fm.source_artifacts) ? fm.source_artifacts.map(String) : [],
      available_at: fm.available_at || null,
      semantic_digest: fm.semantic_digest || null,
      body,
      score: article.score ?? null,
      matchedTerms: Array.isArray(article.matchedTerms) ? [...article.matchedTerms] : [],
    },
    error: null,
  }
}

/**
 * @param {Array<object>} articles
 * @returns {{ entries: object[], errors: string[] }}
 */
export function projectXfReservoirArticles(articles) {
  const entries = []
  const errors = []
  for (const a of (articles || [])) {
    const r = projectXfReservoirArticle(a)
    if (r.error) errors.push(r.error)
    else entries.push(r.entry)
  }
  return { entries, errors }
}

// Coerce a scalar string or array-of-strings into an array. Returns null when
// input is null/undefined; returns [] for empty array. Non-string array items
// are stringified to preserve YAML-parse fidelity.
function coerceStringArray(v) {
  if (v == null) return null
  if (Array.isArray(v)) return v.map(String)
  return [String(v)]
}
