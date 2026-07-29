// Retrieval self-citation — S10 finding #8, scored. PURE.
//
// THE DEFECT, in the pipeline's own words (qa-plan-orchestrator/SKILL.md:84):
// recompiling a wiki article from identical inputs "churns the article, and
// feeds the next run's retrieval its own prior output — the self-citation the
// 2026-07-27 pilot reproduced live".
//
// A run planning BCIN-8194 retrieves an article a PREVIOUS BCIN-8194 run wrote
// and treats it as evidence. It is not evidence; it is the pipeline agreeing
// with itself, and the second run's plan is then "supported" by the first run's
// guesses. Nothing notices, because a retrieved article looks identical
// whoever authored it.
//
// WHY THIS IS AN EVAL CASE AND NOT A GATE. Some self-citation is legitimate — a
// resumed run re-reading its own phase output is the pipeline working. What is
// wrong is the RATIO, silently drifting toward 1 as a feature is re-planned.
// That is a thing to measure over a cohort, not a boolean to fail a run on. The
// plan says so explicitly, and this module deliberately exposes no gate.
//
// The three-way classification is the load-bearing part. An article with no
// provenance is `unknown`, never `independent`: counting unread provenance as
// independent would make the score IMPROVE the less the pipeline recorded,
// which inverts the thing being measured.

const isNonEmptyString = (value) => typeof value === 'string' && value.trim() !== ''
const list = (value) => (Array.isArray(value) ? value.filter((row) => row && typeof row === 'object') : [])

// A feature key is matched on a boundary so BCIN-8194 never matches
// BCIN-81940. The keys in this repo are `<LETTERS>-<DIGITS>`, and they appear
// in article ids as a suffix segment (`advanced-sort-...-BCIN-8337`).
const mentionsKey = (text, featureKey) => {
  if (!isNonEmptyString(text)) return false
  const index = text.indexOf(featureKey)
  if (index === -1) return false
  const after = text[index + featureKey.length]
  return after === undefined || !/[0-9A-Za-z]/.test(after)
}

const provenanceStrings = (article) => [
  article.source_feature,
  article.feature,
  article.source,
  ...(Array.isArray(article.source_files) ? article.source_files : []),
  ...(Array.isArray(article.source_evidence) ? article.source_evidence : []),
].filter(isNonEmptyString)

/**
 * Pure: `'self' | 'independent' | 'unknown'` — who authored the article this
 * run retrieved.
 *
 * The article id counts as provenance ONLY when it carries the feature key,
 * because that is a positive signal. An id that does not mention the key says
 * nothing about where the article came from, so it cannot on its own make an
 * article `independent`.
 */
export function classifyProvenance(featureKey, article) {
  if (!isNonEmptyString(featureKey) || !article || typeof article !== 'object') return 'unknown'

  const claims = provenanceStrings(article)
  if (claims.some((claim) => mentionsKey(claim, featureKey))) return 'self'
  if (mentionsKey(article.id, featureKey)) return 'self'
  return claims.length > 0 ? 'independent' : 'unknown'
}

const unmeasurable = (reason, extra = {}) => ({
  measurable: false,
  score: null,
  reason,
  self_cited: [],
  independent: [],
  unknown: [],
  counted: 0,
  retrieved_total: 0,
  ...extra,
})

/**
 * Pure: the independent fraction of one run's retrieval, plus the articles
 * behind each bucket.
 *
 * `score` is `independent / (independent + self)` — 1 means nothing the run
 * retrieved was its own prior output, 0 means all of it was. Unknown-provenance
 * articles are excluded from the denominator and REPORTED, never folded into
 * either side: a guess wearing the same number as a measurement is the failure
 * this whole subsystem exists to remove.
 *
 * `measurable: false` — never a score — when there is nothing to judge: no
 * feature key, nothing retrieved, or nothing whose provenance could be read. A
 * run that retrieved nothing has not achieved perfect independence, and scoring
 * it 1 would put the pipeline's worst outcome at the top of the leaderboard.
 */
export function scoreRetrievalSelfCitation({ featureKey, retrieved } = {}) {
  if (!isNonEmptyString(featureKey)) {
    return unmeasurable('no feature key was supplied, so there is nothing to compare the retrieval against')
  }

  const articles = list(retrieved)
  if (articles.length === 0) {
    return unmeasurable('this run retrieved nothing, so there is no retrieval to judge — this is not the same as retrieving only independent sources')
  }

  const buckets = { self: [], independent: [], unknown: [] }
  for (const article of articles) buckets[classifyProvenance(featureKey, article)].push(article)

  const counted = buckets.self.length + buckets.independent.length
  const shared = {
    self_cited: buckets.self,
    independent: buckets.independent,
    unknown: buckets.unknown,
    counted,
    retrieved_total: articles.length,
  }

  if (counted === 0) {
    return {
      ...unmeasurable(`all ${articles.length} retrieved articles carry no provenance, so who wrote them cannot be read`),
      ...shared,
    }
  }

  return {
    measurable: true,
    score: buckets.independent.length / counted,
    reason: null,
    ...shared,
  }
}
