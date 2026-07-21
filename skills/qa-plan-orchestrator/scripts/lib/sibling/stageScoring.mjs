// Stage1/stage2 scoring formula for the sibling-candidate ranker (spec §5,
// plan Task 6). Pure: no fs, no network, no shared mutable state, never
// mutates `profile`, `candidate`, or `catalogStats`. Split out of
// ranker.mjs — this is the IDF/recency scoring math ranker.mjs's
// eligibility/rejection/sorting composes over.

import { toTokens, countPhraseMatches, countSurfaceMatches } from './tokenMatching.mjs'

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

export function scoreStage1(profile, candidate, catalogStats, weights) {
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

export function scoreStage2(profile, candidate, catalogStats, config) {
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

export function buildScoreReasons(parts) {
  const reasons = []
  if (parts.titlePhraseMatches) reasons.push(parts.titlePhraseMatches + ' title phrase match(es)')
  if (parts.excerptPhraseMatches) reasons.push(parts.excerptPhraseMatches + ' excerpt phrase match(es)')
  if (parts.bodyPhraseMatches) reasons.push(parts.bodyPhraseMatches + ' page-body phrase match(es)')
  if (parts.xmindPhraseMatches) reasons.push(parts.xmindPhraseMatches + ' XMind phrase match(es)')
  if (parts.titleSurfaceMatches) reasons.push(parts.titleSurfaceMatches + ' title surface match(es)')
  if (parts.excerptSurfaceMatches) reasons.push(parts.excerptSurfaceMatches + ' excerpt surface match(es)')
  return reasons
}
