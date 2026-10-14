// Pure module: shared XF article frontmatter parser + normalizers.
// One source of truth for catalog build AND reservoir projection so they cannot drift.
// Uses the existing lightweight frontmatter parser (articleFrontmatter.parse) —
// NEVER ad-hoc string parsing, NEVER a new YAML dependency.
// No fs, no env, no time. Deterministic.

import { parse as parseFrontmatter } from '../article-schema/articleFrontmatter.mjs'

export const CANONICAL_TARGET_CATEGORIES = Object.freeze([
  'EndToEnd',
  'Core Functional Flows',
  'X-Func',
  'Error Handling / Recovery',
  'Regression / Known Risks',
  'Compatibility',
  'Security',
  'i18n',
  'Accessibility',
  'Performance / Resilience',
  'Out of Scope / Assumptions',
  'cross-cut AC',
])

export const TARGET_CATEGORY_ALIASES = Object.freeze({
  Regression: 'Regression / Known Risks',
  UI: 'Core Functional Flows',
  Functional: 'Core Functional Flows',
  Error: 'Error Handling / Recovery',
  Export: 'Compatibility',
})

const CANONICAL_SET = new Set(CANONICAL_TARGET_CATEGORIES)

/**
 * Parse an article body via the existing lightweight frontmatter parser.
 * @param {string} body
 * @returns {{ frontmatter: object|null, body: string }}
 */
export function parseXfArticleBody(body) {
  return parseFrontmatter(body)
}

/**
 * Normalize an XF article's retrieval keyword field.
 * Precedence: canonical `applies_to_keywords` wins; fall back to
 * `applies_to_feature_keywords`; otherwise empty (valid only for tier: universal).
 *
 * @param {object} frontmatter
 * @returns {{ keywords: string[], source: 'canonical'|'feature_keywords_fallback'|'absent', error: string|null }}
 */
export function normalizeAppliesToKeywords(frontmatter) {
  const fm = frontmatter || {}
  const canonical = fm.applies_to_keywords
  const fallback = fm.applies_to_feature_keywords

  if (canonical !== undefined) {
    if (!Array.isArray(canonical)) {
      return { keywords: [], source: 'canonical', error: 'applies_to_keywords must be an array' }
    }
    return { keywords: canonical.map(String), source: 'canonical', error: null }
  }
  if (fallback !== undefined) {
    if (!Array.isArray(fallback)) {
      return { keywords: [], source: 'feature_keywords_fallback', error: 'applies_to_feature_keywords must be an array' }
    }
    return { keywords: fallback.map(String), source: 'feature_keywords_fallback', error: null }
  }
  return { keywords: [], source: 'absent', error: null }
}

/**
 * Normalize a target_category value: pass canonical through, map known aliases,
 * surface error for unknown / missing values.
 *
 * @param {unknown} raw
 * @returns {{ value: string|null, error: string|null }}
 */
export function normalizeTargetCategory(raw) {
  if (raw == null || raw === '') {
    return { value: null, error: 'target_category is required' }
  }
  const s = String(raw)
  if (CANONICAL_SET.has(s)) return { value: s, error: null }
  if (s in TARGET_CATEGORY_ALIASES) return { value: TARGET_CATEGORY_ALIASES[s], error: null }
  return { value: null, error: `unknown target_category ${s}` }
}
