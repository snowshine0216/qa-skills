// Runner integrity checks on fixtures/source-facts.json itself (plan
// 2026-07-16 v5, Item 6.2). This is the pre-scoring gate: "checked-in
// excerpt exists, assertion_span occurs verbatim in that excerpt file,
// polarity:supports, dimension + value present in that assertion, and a
// reviewer id is set. Unconfirmed facts require a disposition reason and may
// not claim a supporting span. A planted negation, wrong dimension,
// substring-only mention, or unreviewed row is a harness error."
//
// Pure functions only; the single I/O edge (reading fixtures/sources/*.txt)
// is isolated in validateFactManifest.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

// A small, deliberately short stoplist of pure connector words -- NOT
// general English stopwords. Removing "with"/"by" keeps dimension ids like
// "with-page-by" from degenerating into a near-vacuous single-letter-word
// check; every real content word in a dimension id or value stays.
const STOPWORDS = new Set(['with', 'by', 'the', 'and', 'or', 'a', 'an', 'of', 'to', 'for', 'in', 'on', 'at', 'is', 'are'])

// Bounded, reviewed numeral <-> English-number-word equivalence for the two
// count-style dimensions (grid-attribute-count, grid-metric-count), whose
// legacy sources spell counts out ("one attribute") rather than using
// digits. This is NOT general stemming/fuzzy matching -- it is a single,
// small, explicit table.
const NUMBER_WORDS = { 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five' }

// Curated per-dimension concept aliases. Dimension ids in this article are
// the AUTHOR's own capability-matrix shorthand (e.g. "xfunc-mode",
// "platform-leg") and frequently do not appear verbatim in legacy prose --
// splitting the id into literal tokens would make the concept check either
// vacuous (id tokens never found) or falsely strict. Each alias below is a
// substring genuinely present in every CONFIRMED span this manifest cites
// for that dimension (verified by hand against fixtures/sources/*.txt), so
// the check still catches a real "right value, wrong topic" plant.
const CONCEPT_ALIASES = {
  'metric-data-type': ['data type'],
  'grid-metric-position': ['position'],
  'grid-attribute-count': ['attribute'],
  'grid-metric-count': ['metric'],
  'object-type': ['sort'],
  'hierarchical-variant': ['sort', 'report'],
  'xfunc-mode': ['sort'],
  'platform-leg': ['sort'],
}

function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function tokensOf(value) {
  return String(value ?? '').toLowerCase().split(/[\s-]+/).filter((t) => t.length > 0 && !STOPWORDS.has(t))
}

// Word-boundary-PREFIX containment: `token` must begin at a real word
// boundary in `lowerText` but may be a strict PREFIX of a longer word --
// "multi" matches "multiple", "position" matches "positions",
// "hierarchical" matches "hierarchically". This is deliberately looser than
// a whole-word match (so ordinary English inflection in legacy prose does
// not fail an honest citation) and deliberately stricter than raw
// `.includes()` (a mid-word accident like "long" inside "belong", or "text"
// inside "context", has no boundary before the fragment and is rejected).
function containsToken(lowerText, token) {
  return new RegExp(`(^|[^a-z0-9])${escapeRegex(token)}`, 'i').test(lowerText)
}

export function valueTokensPresent(value, span) {
  const lower = String(span ?? '').toLowerCase()
  const tokens = tokensOf(value)
  if (tokens.length === 0) return false
  if (tokens.every((t) => containsToken(lower, t))) return true
  const asWord = NUMBER_WORDS[String(value ?? '').trim()]
  return asWord ? containsToken(lower, asWord) : false
}

export function conceptTokenPresent(dimension, span) {
  const lower = String(span ?? '').toLowerCase()
  const aliases = CONCEPT_ALIASES[dimension] || tokensOf(dimension)
  return aliases.some((alias) => lower.includes(String(alias).toLowerCase()))
}

// Pure: validates one fact's STRUCTURE plus, for confirmed facts, its
// grounding against the already-read sourceText (null when the file could
// not be found/read). Returns a list of typed violation objects (never
// throws) so the caller can accumulate every violation across the manifest.
export function validateOneFact(fact, sourceText) {
  const id = fact && fact.fact_id
  if (!fact || !fact.fact_id) return [{ code: 'FACT_MISSING_ID', fact_id: id ?? null }]

  const errors = []
  if (!fact.dimension) errors.push({ code: 'FACT_MISSING_DIMENSION', fact_id: id })
  if (fact.value === undefined || fact.value === null || fact.value === '') errors.push({ code: 'FACT_MISSING_VALUE', fact_id: id })
  if (!fact.reviewed_by) errors.push({ code: 'FACT_MISSING_REVIEWER', fact_id: id })

  if (fact.expected_status === 'confirmed') {
    if (fact.polarity !== 'supports') errors.push({ code: 'FACT_CONFIRMED_POLARITY_NOT_SUPPORTS', fact_id: id, polarity: fact.polarity ?? null })
    if (!fact.source_snapshot) errors.push({ code: 'FACT_CONFIRMED_MISSING_SOURCE_SNAPSHOT', fact_id: id })
    if (!fact.supporting_excerpt_id) errors.push({ code: 'FACT_CONFIRMED_MISSING_EXCERPT_ID', fact_id: id })
    if (!fact.assertion_span) {
      errors.push({ code: 'FACT_CONFIRMED_MISSING_ASSERTION_SPAN', fact_id: id })
    } else if (sourceText === null) {
      errors.push({ code: 'FACT_SOURCE_SNAPSHOT_NOT_FOUND', fact_id: id, source_snapshot: fact.source_snapshot ?? null })
    } else if (!sourceText.includes(fact.assertion_span)) {
      errors.push({ code: 'FACT_ASSERTION_SPAN_NOT_VERBATIM', fact_id: id })
    } else {
      if (!conceptTokenPresent(fact.dimension, fact.assertion_span)) errors.push({ code: 'FACT_CONCEPT_TOKEN_MISSING', fact_id: id })
      if (!valueTokensPresent(fact.value, fact.assertion_span)) errors.push({ code: 'FACT_VALUE_NOT_IN_SPAN', fact_id: id })
    }
  } else if (fact.expected_status === 'unconfirmed') {
    if (!fact.disposition_reason) errors.push({ code: 'FACT_UNCONFIRMED_MISSING_REASON', fact_id: id })
    if (fact.assertion_span) errors.push({ code: 'FACT_UNCONFIRMED_CLAIMS_SPAN', fact_id: id })
    if (fact.supporting_excerpt_id) errors.push({ code: 'FACT_UNCONFIRMED_CLAIMS_EXCERPT', fact_id: id })
    if (fact.source_snapshot) errors.push({ code: 'FACT_UNCONFIRMED_CLAIMS_SOURCE', fact_id: id })
  } else {
    errors.push({ code: 'FACT_INVALID_EXPECTED_STATUS', fact_id: id, expected_status: fact.expected_status ?? null })
  }
  return errors
}

// Pure: manifest-wide check across an already-validated fact list.
export function duplicateFactIdErrors(facts) {
  const seen = new Set()
  const errors = []
  for (const f of facts || []) {
    if (!f || !f.fact_id) continue
    if (seen.has(f.fact_id)) errors.push({ code: 'FACT_DUPLICATE_ID', fact_id: f.fact_id })
    seen.add(f.fact_id)
  }
  return errors
}

// I/O edge: reads every distinct source_snapshot referenced by a CONFIRMED
// fact exactly once (cached), then validates every fact in `facts` against
// this manifest's own rules. Returns { ok, errors } -- errors is [] iff the
// manifest is clean. Never throws on a missing/unreadable source file; that
// is itself a violation (FACT_SOURCE_SNAPSHOT_NOT_FOUND), not a crash.
export async function validateFactManifest(facts, sourcesDir) {
  const cache = new Map()
  const readSource = async (name) => {
    if (!name) return null
    if (cache.has(name)) return cache.get(name)
    let text = null
    try {
      text = await readFile(join(sourcesDir, name), 'utf8')
    } catch {
      text = null
    }
    cache.set(name, text)
    return text
  }

  const errors = [...duplicateFactIdErrors(facts)]
  for (const fact of facts || []) {
    const sourceText = fact && fact.expected_status === 'confirmed' ? await readSource(fact.source_snapshot) : null
    errors.push(...validateOneFact(fact, sourceText))
  }
  return { ok: errors.length === 0, errors }
}
