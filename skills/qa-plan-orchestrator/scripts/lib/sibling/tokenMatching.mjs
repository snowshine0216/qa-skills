// Token/phrase containment-matching primitives for the sibling-candidate
// ranker (spec §5, plan Task 6). Pure: no fs, no network, no shared mutable
// state, never mutates its inputs. Split out of ranker.mjs — these are the
// exact-contiguous-match building blocks that BOTH stageScoring.mjs (IDF/
// recency scoring) and ranker.mjs (eligibility/rejection) compose over.

import { tokenize } from './tokenize.mjs'

export function toTokens(text) {
  return tokenize(text || '')
}

// Phrases are already normalized, space-joined token sequences (produced by
// extractPhrases in profile.mjs) — split, don't re-tokenize.
function phraseTokenSequence(phrase) {
  return String(phrase).split(' ').filter(Boolean)
}

export function containsContiguous(haystackTokens, needleTokens) {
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

export function countPhraseMatches(phrases, fieldTokens) {
  return (phrases || []).filter((phrase) => containsContiguous(fieldTokens, phraseTokenSequence(phrase))).length
}

// Surface tokens may be hyphen-joined slugs ("library-report") or
// space-joined phrases; tokenizing the surface string itself normalizes
// either shape into a token sequence comparable to field tokens.
export function countSurfaceMatches(surfaceTokens, fieldTokens) {
  return (surfaceTokens || []).filter((surface) => containsContiguous(fieldTokens, toTokens(surface))).length
}

export function matchedPhrases(phrases, fieldTokenLists) {
  return (phrases || []).filter((phrase) =>
    fieldTokenLists.some((tokens) => containsContiguous(tokens, phraseTokenSequence(phrase))),
  )
}

export function matchedDistinctiveOrSurfaceTokens(profile, fieldTokenLists) {
  const distinctive = (profile.distinctive_tokens || []).filter((token) =>
    fieldTokenLists.some((tokens) => tokens.includes(token)),
  )
  const surface = (profile.surface_tokens || []).filter((surface) =>
    fieldTokenLists.some((tokens) => containsContiguous(tokens, toTokens(surface))),
  )
  return new Set([...distinctive.map((t) => 'd:' + t), ...surface.map((s) => 's:' + s)])
}

export function hasGenericOverlap(profile, fieldTokenLists) {
  const generic = new Set(profile.generic_tokens || [])
  return fieldTokenLists.some((tokens) => tokens.some((t) => generic.has(t)))
}
