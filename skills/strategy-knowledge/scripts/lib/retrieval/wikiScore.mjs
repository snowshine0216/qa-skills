// skills/strategy-knowledge/scripts/lib/retrieval/wikiScore.mjs
// Pure helpers for word-boundary scoring of catalog entries against query terms.
// Extracted from wikiRetrieval.mjs to keep that file under the 200-line soft target (AC-X-3).

const STOPWORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'in', 'is',
  'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'was', 'were', 'with',
])

// Escape a user-supplied query term for use inside a RegExp.
function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Build matchable token set from article tags (full tag + hyphen-split components).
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
 * Score a catalog entry against query terms using word-boundary matching.
 * title→3pts, tag→2pts, search_text→1pt per term.
 *
 * @param {{ title: string, tags: string[], search_text: string }} entry
 * @param {string[]} terms
 * @returns {{ score: number, matchedTerms: string[] }}
 */
export function scoreEntry(entry, terms) {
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

export function filterSubstantiveTerms(terms) {
  return terms.filter((term) => term.length > 1 && !STOPWORDS.has(term))
}

export function applySameFeaturePenalty(row, featureId) {
  const key = String(featureId || '').trim().toLowerCase()
  if (!key || row.score <= 0) return { ...row, scoreAdjustments: [] }
  const source = String(row.entry.source || '').toLowerCase()
  const sourceTokens = source.split(/[^a-z0-9-]+/).filter(Boolean)
  if (!sourceTokens.includes('qa-plan-orchestrator') || !sourceTokens.includes(key)) {
    return { ...row, scoreAdjustments: [] }
  }
  const score = Math.max(1, Math.floor(row.score / 2))
  return {
    ...row,
    score,
    scoreAdjustments: [{ code: 'same_feature_prior_output', scoreBefore: row.score, scoreAfter: score }],
  }
}
