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

const FIELD_WEIGHTS = Object.freeze({ title: 3, tag: 2, search_text: 1 })

const normalizeText = (value) => String(value || '').toLowerCase().replace(/[^a-z0-9-]+/g, ' ').trim()

function queryModel(querySources = []) {
  const sources = querySources
    .filter((row) => row && typeof row.text === 'string' && row.text.trim())
    .map((row) => ({ source: String(row.source || 'query'), text: normalizeText(row.text) }))
  const termSources = new Map()
  for (const row of sources) {
    for (const term of filterSubstantiveTerms(row.text.split(/\s+/).filter(Boolean))) {
      termSources.set(term, new Set([...(termSources.get(term) || []), row.source]))
    }
  }
  return { sources, terms: [...termSources.keys()], termSources }
}

function entryFields(entry) {
  return {
    title: normalizeText(entry.title),
    tag: [...tagTokenSet(entry.tags)].join(' '),
    search_text: normalizeText(entry.search_text),
  }
}

const hasTerm = (text, term) => new RegExp(`\\b${escapeRegex(term)}\\b`, 'i').test(text)

function documentFrequencies(entries, terms) {
  return Object.fromEntries(terms.map((term) => [term, entries.reduce((count, entry) => {
    const fields = entryFields(entry)
    return count + (Object.values(fields).some((text) => hasTerm(text, term)) ? 1 : 0)
  }, 0)]))
}

function contributionsFor(entry, model, frequencies, corpusSize) {
  const fields = entryFields(entry)
  const contributions = []
  for (const term of model.terms) {
    const idf = Math.log((corpusSize + 1) / ((frequencies[term] || 0) + 1)) + 1
    for (const [field, weight] of Object.entries(FIELD_WEIGHTS)) {
      if (hasTerm(fields[field], term)) {
        contributions.push({ term, field, weight, idf: Number(idf.toFixed(4)), value: Number((weight * idf).toFixed(4)) })
      }
    }
  }
  return contributions
}

function bonusesFor(entry, model) {
  const haystack = `${normalizeText(entry.title)} ${normalizeText(entry.search_text)}`
  const key = model.sources.find((row) => row.source === 'feature_key')?.text
  const exactKeyBonus = key && hasTerm(haystack, key) ? 8 : 0
  const exactPhrase = model.sources.find((row) => row.text.split(' ').length > 1 && haystack.includes(row.text))
  return { exactKeyBonus, exactPhraseBonus: exactPhrase ? 5 : 0, exactPhrase: exactPhrase?.text || null }
}

function acceptanceFor({ model, matchedTerms, contributions, bonuses, frequencies, corpusSize }) {
  if (bonuses.exactKeyBonus || bonuses.exactPhraseBonus) return { accepted: true, gate: 'exact_key_or_phrase', reason: null }
  if (model.terms.length === 0 || matchedTerms.length === 0) return { accepted: false, gate: 'overlap', reason: 'no_substantive_overlap' }
  if (model.terms.length === 1) {
    const rare = (frequencies[matchedTerms[0]] || corpusSize) <= Math.max(1, Math.floor(corpusSize / 3))
    const exactField = contributions.some((row) => row.field === 'title' || row.field === 'tag')
    return rare || exactField
      ? { accepted: true, gate: 'single_term_exact_or_rare', reason: null }
      : { accepted: false, gate: 'single_term_exact_or_rare', reason: 'generic_single_term' }
  }
  const minimum = model.terms.length >= 10 ? 4 : model.terms.length >= 5 ? 3 : 2
  const coverage = matchedTerms.length / model.terms.length
  const anchored = contributions.some((row) => row.field === 'title' || row.field === 'tag')
  const distinctiveCeiling = Math.max(2, Math.floor(corpusSize * 0.08))
  const distinctive = model.terms.filter((term) => (frequencies[term] || 0) <= distinctiveCeiling)
  const distinctiveFloor = Math.min(model.terms.length >= 10 ? 3 : 2, distinctive.length)
  const hasDistinctive = distinctiveFloor === 0
    || matchedTerms.filter((term) => distinctive.includes(term)).length >= distinctiveFloor
  return anchored && hasDistinctive && matchedTerms.length >= minimum && coverage >= 0.12
    ? { accepted: true, gate: 'coherent_multi_term', reason: null }
    : { accepted: false, gate: 'coherent_multi_term', reason: !anchored
      ? 'unanchored_body_overlap'
      : !hasDistinctive ? 'no_distinctive_term' : 'insufficient_coherent_overlap' }
}

function explainEntry(entry, model, frequencies, corpusSize) {
  const scoreContributions = contributionsFor(entry, model, frequencies, corpusSize)
  const matchedTerms = [...new Set(scoreContributions.map((row) => row.term))]
  const bonuses = bonusesFor(entry, model)
  const weightedScore = scoreContributions.reduce((sum, row) => sum + row.value, 0)
    + bonuses.exactKeyBonus + bonuses.exactPhraseBonus
  const acceptanceGate = acceptanceFor({ model, matchedTerms, contributions: scoreContributions, bonuses, frequencies, corpusSize })
  return {
    entry,
    score: Number(weightedScore.toFixed(4)),
    weightedScore: Number(weightedScore.toFixed(4)),
    matchedTerms,
    distinctMatchedTerms: matchedTerms.length,
    coverageRatio: model.terms.length ? Number((matchedTerms.length / model.terms.length).toFixed(4)) : 0,
    documentFrequency: Object.fromEntries(matchedTerms.map((term) => [term, frequencies[term]])),
    scoreContributions,
    ...bonuses,
    acceptanceGate,
    rejectionReason: acceptanceGate.reason,
    querySources: model.sources,
  }
}

/** Pure explainable ranking; deterministic score-descending then slug. */
export function rankExplainableEntries(entries = [], querySources = [], { featureId = null } = {}) {
  const model = queryModel(querySources)
  const frequencies = documentFrequencies(entries, model.terms)
  return entries
    .map((entry) => applySameFeaturePenalty(explainEntry(entry, model, frequencies, entries.length), featureId))
    .sort((left, right) => right.score - left.score || String(left.entry.slug).localeCompare(String(right.entry.slug)))
}
