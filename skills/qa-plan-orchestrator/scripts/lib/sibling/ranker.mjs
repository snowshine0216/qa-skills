// Versioned two-stage sibling-candidate ranker + CQL query builder
// (spec §5, plan Task 6). Pure: no fs, no network, no shared mutable state.
// Never mutates `profile`, `candidates`, or `catalogStats`.
//
// Token/phrase matching primitives live in tokenMatching.mjs; stage1/stage2
// scoring math lives in stageScoring.mjs. This module is the composition
// root: eligibility/rejection classification, sorting, and the public
// buildSiblingQueries/rankSiblingCandidates/rerankHydratedCandidates API.

import { matchedPhrases, matchedDistinctiveOrSurfaceTokens, hasGenericOverlap } from './tokenMatching.mjs'
import { scoreStage1, scoreStage2, buildScoreReasons } from './stageScoring.mjs'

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
