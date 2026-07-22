// skills/strategy-knowledge/scripts/lib/xf-reservoir/xfReservoirFilter.mjs
// Pure helper: applies the deterministic token-bag filter to a list of catalog entries.
// Extracted from wikiRetrieval.mjs to keep that file under the 200-line soft target
// (per AC-X-3 of item 002 spec).
//
// Inputs:
//   entries — array of catalog entries (already filtered by status + type + excludeType)
//   opts.keywords — Set<string>; may be empty (degenerate case)
//   opts.minOverlap — non-negative integer; the per-call floor
//   opts.includeUniversal — boolean; whether to bypass the floor for tier=universal entries
//
// Outputs:
//   Array<{ entry, overlapTokens: string[] }>
//   where `overlapTokens` is the sorted list of tokens that contributed to the match (used
//   to populate matchedTerms in wikiRetrieval).
//
// No side effects, no I/O, no LLM. Per ADR-0002.

import { tokenize, countOverlap } from '../retrieval/tokenBagOverlap.mjs'

/**
 * Score eligible entries in three modes — query, keywords, or query+keywords.
 * Extracted from wikiRetrieval.mjs to keep that file under 200 lines (AC-X-3).
 *
 * @param {Array<object>} eligible - entries already filtered by status/type/excludeType
 * @param {Array<string>} queryTerms - lowercased, split query terms (may be empty)
 * @param {Array<{ entry, overlapTokens: string[] }> | null} tokenBagSurvivors - null = legacy query mode
 * @param {boolean} useTokenBag
 * @param {Function} scoreEntry - imported from wikiRetrieval.mjs
 * @returns {{ scored: Array<{ entry, score, matchedTerms }>, mode: string }}
 */
export function buildScoredEntries(eligible, queryTerms, tokenBagSurvivors, useTokenBag, scoreEntry) {
  const hasQuery = queryTerms.length > 0

  if (useTokenBag && hasQuery) {
    const scored = tokenBagSurvivors.map(({ entry, overlapTokens }) => {
      const { score, matchedTerms } = scoreEntry(entry, queryTerms)
      const merged = new Set([...overlapTokens, ...matchedTerms])
      return { entry, score: score > 0 ? score : 1, matchedTerms: [...merged] }
    }).filter(({ score }) => score > 0)
    return { scored, mode: 'query+keywords' }
  }

  if (useTokenBag) {
    const scored = tokenBagSurvivors.map(({ entry, overlapTokens }) => ({
      entry, score: 1, matchedTerms: overlapTokens,
    }))
    return { scored, mode: 'keywords' }
  }

  // Legacy query mode
  const scored = eligible.map(entry => {
    if (!hasQuery) return { entry, score: 1, matchedTerms: [] }
    const { score, matchedTerms } = scoreEntry(entry, queryTerms)
    return { entry, score, matchedTerms }
  }).filter(({ score }) => score > 0)
  return { scored, mode: 'query' }
}

/**
 * @param {Array<object>} eligibleEntries
 * @param {{ keywords: Set<string>, minOverlap: number, includeUniversal: boolean }} opts
 * @returns {Array<{ entry: object, overlapTokens: string[] }>}
 */
export function filterByTokenBag(eligibleEntries, opts) {
  const { keywords, minOverlap, includeUniversal } = opts
  const survivors = []

  for (const entry of eligibleEntries) {
    const rawKw = entry.applies_to_keywords
    const isUniversal = Array.isArray(rawKw) && rawKw.length === 0
    const hasKwField = Array.isArray(rawKw)

    // Universal-tier bypass: applies_to_keywords: [] AND includeUniversal flag set.
    if (isUniversal) {
      if (includeUniversal) {
        survivors.push({ entry, overlapTokens: [] })
      }
      continue
    }

    // Entry has no applies_to_keywords field at all (e.g., a domain/operational article).
    // Without keywords to overlap against, it cannot match the token-bag filter — drop it.
    if (!hasKwField) continue

    // Degenerate case: keywords Set is empty (caller passed --include-universal alone).
    // No domain-tagged article can match — drop.
    if (keywords.size === 0) continue

    // Standard domain-tagged path.
    const entryTokens = tokenize(rawKw)
    const overlap = countOverlap(keywords, entryTokens)

    // Per-article floor takes precedence when stricter (AC-WR-3 Math.max).
    const perArticleFloor = Number(entry.minimum_keyword_overlap) || 0
    const threshold = Math.max(minOverlap, perArticleFloor)

    if (overlap >= threshold) {
      // Compute the actual overlapping tokens so matchedTerms can show *why* the article matched.
      const overlapTokens = []
      for (const tok of keywords) {
        if (entryTokens.has(tok)) overlapTokens.push(tok)
      }
      overlapTokens.sort()
      survivors.push({ entry, overlapTokens })
    }
  }

  return survivors
}
