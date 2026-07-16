// Versioned two-stage sibling-candidate ranker + CQL query builder
// (spec §5, plan Task 6). Pure: no fs, no network, no shared mutable state.
// Never mutates `profile`, `candidates`, or `catalogStats`.

import { tokenize } from './tokenize.mjs'

// ---------------------------------------------------------------------------
// Tokenization / exact-contiguous-match helpers (no stemming, no fuzzy credit)
// ---------------------------------------------------------------------------

function toTokens(text) {
  return tokenize(text || '')
}

// Phrases are already normalized, space-joined token sequences (produced by
// extractPhrases in profile.mjs) — split, don't re-tokenize.
function phraseTokenSequence(phrase) {
  return String(phrase).split(' ').filter(Boolean)
}

function containsContiguous(haystackTokens, needleTokens) {
  if (needleTokens.length === 0) return false
  for (let i = 0; i + needleTokens.length <= haystackTokens.length; i += 1) {
    let matched = true
    for (let j = 0; j < needleTokens.length; j += 1) {
      if (haystackTokens[i + j] !== needleTokens[j]) {
        matched = false
        break
      }
    }
    if (matched) return true
  }
  return false
}

function countPhraseMatches(phrases, fieldTokens) {
  return (phrases || []).filter((phrase) => containsContiguous(fieldTokens, phraseTokenSequence(phrase))).length
}

// Surface tokens may be hyphen-joined slugs ("library-report") or
// space-joined phrases; tokenizing the surface string itself normalizes
// either shape into a token sequence comparable to field tokens.
function countSurfaceMatches(surfaceTokens, fieldTokens) {
  return (surfaceTokens || []).filter((surface) => containsContiguous(fieldTokens, toTokens(surface))).length
}

function matchedPhrases(phrases, fieldTokenLists) {
  return (phrases || []).filter((phrase) =>
    fieldTokenLists.some((tokens) => containsContiguous(tokens, phraseTokenSequence(phrase))),
  )
}

function matchedDistinctiveOrSurfaceTokens(profile, fieldTokenLists) {
  const distinctive = (profile.distinctive_tokens || []).filter((token) =>
    fieldTokenLists.some((tokens) => tokens.includes(token)),
  )
  const surface = (profile.surface_tokens || []).filter((surface) =>
    fieldTokenLists.some((tokens) => containsContiguous(tokens, toTokens(surface))),
  )
  return new Set([...distinctive.map((t) => 'd:' + t), ...surface.map((s) => 's:' + s)])
}

function hasGenericOverlap(profile, fieldTokenLists) {
  const generic = new Set(profile.generic_tokens || [])
  return fieldTokenLists.some((tokens) => tokens.some((t) => generic.has(t)))
}

// ---------------------------------------------------------------------------
// IDF + recency lookups
// ---------------------------------------------------------------------------

// Falls back to the formula's own df=0 case (a distinctive token absent from
// every catalog row is maximally rare) when computeIdf has no entry for it.
function lookupIdf(catalogStats, token) {
  const cached = catalogStats?.idf?.get?.(token)
  if (cached !== undefined) return cached
  const N = catalogStats?.N || 0
  return Math.log(N + 1) + 1
}

function distinctiveIdfStage1(distinctiveTokens, titleTokens, excerptTokens, catalogStats, weights) {
  let sum = 0
  for (const token of distinctiveTokens || []) {
    const inTitle = titleTokens.includes(token)
    const inExcerpt = excerptTokens.includes(token)
    if (!inTitle && !inExcerpt) continue
    const idf = lookupIdf(catalogStats, token)
    sum += idf * ((inTitle ? weights.distinctive_idf_title : 0) + (inExcerpt ? weights.distinctive_idf_excerpt : 0))
  }
  return sum
}

function distinctiveIdfStage2Extra(distinctiveTokens, bodyTokens, xmindTokens, catalogStats, weights) {
  let sum = 0
  for (const token of distinctiveTokens || []) {
    const inBody = bodyTokens.includes(token)
    const inXmind = xmindTokens.includes(token)
    if (!inBody && !inXmind) continue
    const idf = lookupIdf(catalogStats, token)
    sum += idf * ((inBody ? weights.distinctive_idf_body : 0) + (inXmind ? weights.distinctive_idf_xmind : 0))
  }
  return sum
}

function recencyBonus(recency, oldestYYMM, weights) {
  if (recency == null || oldestYYMM == null) return 0
  const raw = (recency - oldestYYMM) / weights.recency_divisor_months
  return Math.min(weights.recency_max_bonus, Math.max(0, raw))
}

// ---------------------------------------------------------------------------
// Stage scoring
// ---------------------------------------------------------------------------

function scoreStage1(profile, candidate, catalogStats, weights) {
  const titleTokens = toTokens(candidate.title)
  const excerptTokens = toTokens(candidate.excerpt)

  const titlePhraseMatches = countPhraseMatches(profile.phrases, titleTokens)
  const excerptPhraseMatches = countPhraseMatches(profile.phrases, excerptTokens)
  const titleSurfaceMatches = countSurfaceMatches(profile.surface_tokens, titleTokens)
  const excerptSurfaceMatches = countSurfaceMatches(profile.surface_tokens, excerptTokens)
  const distinctiveIdf = distinctiveIdfStage1(profile.distinctive_tokens, titleTokens, excerptTokens, catalogStats, weights)
  const recency = recencyBonus(candidate.recency, catalogStats?.oldestYYMM, weights)

  const score =
    weights.title_phrase * titlePhraseMatches +
    weights.excerpt_phrase * excerptPhraseMatches +
    distinctiveIdf +
    weights.title_surface * titleSurfaceMatches +
    weights.excerpt_surface * excerptSurfaceMatches +
    recency

  return {
    score,
    titleTokens,
    excerptTokens,
    titlePhraseMatches,
    excerptPhraseMatches,
    titleSurfaceMatches,
    excerptSurfaceMatches,
  }
}

function scoreStage2(profile, candidate, catalogStats, config) {
  const stage1 = scoreStage1(profile, candidate, catalogStats, config.weights.stage1)
  const bodyTokens = toTokens(candidate.page_body)
  const xmindTokens = toTokens((candidate.xmind_texts || []).join(' '))

  const bodyPhraseMatches = countPhraseMatches(profile.phrases, bodyTokens)
  const xmindPhraseMatches = countPhraseMatches(profile.phrases, xmindTokens)
  const distinctiveExtra = distinctiveIdfStage2Extra(
    profile.distinctive_tokens,
    bodyTokens,
    xmindTokens,
    catalogStats,
    config.weights.stage2,
  )

  const stage2Score =
    stage1.score +
    config.weights.stage2.page_body_phrase * bodyPhraseMatches +
    config.weights.stage2.xmind_phrase * xmindPhraseMatches +
    distinctiveExtra

  return {
    stage1,
    stage2Score,
    bodyTokens,
    xmindTokens,
    bodyPhraseMatches,
    xmindPhraseMatches,
    allFieldTokenLists: [stage1.titleTokens, stage1.excerptTokens, bodyTokens, xmindTokens],
  }
}

function buildScoreReasons(parts) {
  const reasons = []
  if (parts.titlePhraseMatches) reasons.push(parts.titlePhraseMatches + ' title phrase match(es)')
  if (parts.excerptPhraseMatches) reasons.push(parts.excerptPhraseMatches + ' excerpt phrase match(es)')
  if (parts.bodyPhraseMatches) reasons.push(parts.bodyPhraseMatches + ' page-body phrase match(es)')
  if (parts.xmindPhraseMatches) reasons.push(parts.xmindPhraseMatches + ' XMind phrase match(es)')
  if (parts.titleSurfaceMatches) reasons.push(parts.titleSurfaceMatches + ' title surface match(es)')
  if (parts.excerptSurfaceMatches) reasons.push(parts.excerptSurfaceMatches + ' excerpt surface match(es)')
  return reasons
}

// ---------------------------------------------------------------------------
// Eligibility, rejection classification, sorting
// ---------------------------------------------------------------------------

function isEligible(score, minScore, phraseMatchCount, distinctiveOrSurfaceCount) {
  return score >= minScore && (phraseMatchCount >= 1 || distinctiveOrSurfaceCount >= 2)
}

function classifyRejection({ score, minScore, phraseMatchCount, distinctiveOrSurfaceCount, genericOverlap }) {
  if (score < minScore) {
    if (phraseMatchCount === 0 && distinctiveOrSurfaceCount === 0 && genericOverlap) {
      return { reason_code: 'generic-only', reason: 'only generic tokens overlap; no phrase or distinctive/surface signal' }
    }
    return { reason_code: 'below-threshold', reason: 'stage score ' + score + ' is below the required minimum ' + minScore }
  }
  return {
    reason_code: 'insufficient-distinct-matches',
    reason: 'score met the minimum but fewer than one phrase match or two distinct distinctive/surface token matches',
  }
}

function comparePageId(a, b) {
  const na = Number(a)
  const nb = Number(b)
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0
}

// Stage score desc, phrase-match count desc, parsed recency desc, page id asc.
function sortRanked(rows, scoreKey) {
  return [...rows].sort((a, b) => {
    if (b[scoreKey] !== a[scoreKey]) return b[scoreKey] - a[scoreKey]
    if (b.phrase_match_count !== a.phrase_match_count) return b.phrase_match_count - a.phrase_match_count
    const recA = a.recency ?? -Infinity
    const recB = b.recency ?? -Infinity
    if (recB !== recA) return recB - recA
    return comparePageId(a.page_id, b.page_id)
  })
}

function toRejectedRow(candidate, stage, score, reasonParts) {
  const row = { page_id: candidate.page_id, title: candidate.title, stage, score, ...reasonParts }
  if (candidate.page_key !== undefined) row.page_key = candidate.page_key
  return row
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

function escapeCql(phrase) {
  return String(phrase).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

export function buildSiblingQueries(profile, config, { indexPageId } = {}) {
  const phrases = (profile?.phrases || []).slice(0, 3)
  if (phrases.length === 0) return []
  return phrases.map(
    (phrase) => 'type = page AND ancestor = ' + indexPageId + ' AND siteSearch ~ "' + escapeCql(phrase) + '"',
  )
}

export function rankSiblingCandidates({ profile, candidates, catalogStats, config }) {
  const weights = config.weights.stage1
  const minScore = config.thresholds.stage1_min
  const eligibleRows = []
  const rejected = []

  for (const candidate of candidates || []) {
    const result = scoreStage1(profile, candidate, catalogStats, weights)
    const fieldTokenLists = [result.titleTokens, result.excerptTokens]
    const phraseMatchCount = matchedPhrases(profile.phrases, fieldTokenLists).length
    const distinctiveOrSurfaceCount = matchedDistinctiveOrSurfaceTokens(profile, fieldTokenLists).size

    if (isEligible(result.score, minScore, phraseMatchCount, distinctiveOrSurfaceCount)) {
      eligibleRows.push({
        ...candidate,
        stage1_score: result.score,
        phrase_match_count: phraseMatchCount,
      })
    } else {
      const genericOverlap = hasGenericOverlap(profile, fieldTokenLists)
      const reasonParts = classifyRejection({
        score: result.score,
        minScore,
        phraseMatchCount,
        distinctiveOrSurfaceCount,
        genericOverlap,
      })
      rejected.push(toRejectedRow(candidate, 'stage1', result.score, reasonParts))
    }
  }

  const sorted = sortRanked(eligibleRows, 'stage1_score')
  return { eligible: sorted.slice(0, config.thresholds.hydrate_cap), rejected }
}

export function rerankHydratedCandidates({ profile, candidates, catalogStats, config }) {
  const minScore = config.thresholds.stage2_min
  const selectedRows = []
  const rejected = []

  for (const candidate of candidates || []) {
    const result = scoreStage2(profile, candidate, catalogStats, config)
    const phraseMatchCount = matchedPhrases(profile.phrases, result.allFieldTokenLists).length
    const distinctiveOrSurfaceCount = matchedDistinctiveOrSurfaceTokens(profile, result.allFieldTokenLists).size

    if (isEligible(result.stage2Score, minScore, phraseMatchCount, distinctiveOrSurfaceCount)) {
      const row = {
        page_id: candidate.page_id,
        title: candidate.title,
        recency: candidate.recency,
        stage1_score: result.stage1.score,
        stage2_score: result.stage2Score,
        score_reasons: buildScoreReasons({ ...result.stage1, bodyPhraseMatches: result.bodyPhraseMatches, xmindPhraseMatches: result.xmindPhraseMatches }),
        phrase_match_count: phraseMatchCount,
      }
      if (candidate.page_key !== undefined) row.page_key = candidate.page_key
      if (candidate.folder_id !== undefined) row.folder_id = candidate.folder_id
      if (candidate.folder_title !== undefined) row.folder_title = candidate.folder_title
      selectedRows.push(row)
    } else {
      const genericOverlap = hasGenericOverlap(profile, result.allFieldTokenLists)
      const reasonParts = classifyRejection({
        score: result.stage2Score,
        minScore,
        phraseMatchCount,
        distinctiveOrSurfaceCount,
        genericOverlap,
      })
      rejected.push(toRejectedRow(candidate, 'stage2', result.stage2Score, reasonParts))
    }
  }

  const sorted = sortRanked(selectedRows, 'stage2_score')
  return { selected: sorted.slice(0, config.thresholds.select_cap), rejected }
}
