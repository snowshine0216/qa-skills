// Pure module: selects draft articles to promote and, for each, the best
// existing reviewed article to refactor it into. No fs, no LLM, no env.
//
// Promotion lifecycle (Fix 1): a draft is either
//   * refactored INTO a related reviewed article (same type, no conflicting
//     feature key, ≥2 shared tags AND title Jaccard ≥ 0.4 — same pairing as
//     compile-time findMergeTarget), or
//   * promoted standalone to reviewed when no related article exists (novel draft).
// This module only computes the pairing; I/O and LLM dispatch live in promote.mjs.

import { isCapabilityMatrixEntry } from '../capability-guard/capabilityMatrixGuard.mjs'
import { tokenize, jaccard } from '../compile/mergeDetector.mjs'

const DRAFT_STATUS = 'draft'
const TARGET_STATUS = 'reviewed'
const MIN_SHARED_TAGS = 2
const MIN_TITLE_JACCARD = 0.4
const ISSUE_KEY_RE = /[A-Z]{2,}-\d+/
// cross_functional articles are the XF reservoir: Phase 4.5 consumes them as
// drafts by design, so promotion must never flip or merge them.
const PROMOTABLE_TYPES = new Set(['domain', 'operational'])

const lowerTagSet = (entry) =>
  new Set((Array.isArray(entry?.tags) ? entry.tags : []).map((t) => String(t).toLowerCase()))

function extractIssueKey(entry) {
  const fromSlug = String(entry?.slug || '').match(ISSUE_KEY_RE)
  if (fromSlug) return fromSlug[0]
  const fromSource = String(entry?.source || '').match(ISSUE_KEY_RE)
  return fromSource ? fromSource[0] : null
}

function featureKeysConflict(draft, candidate) {
  const draftKey = extractIssueKey(draft)
  const candidateKey = extractIssueKey(candidate)
  return Boolean(draftKey && candidateKey && draftKey !== candidateKey)
}

function sharedTagCount(draftTags, candidate) {
  const candidateTags = lowerTagSet(candidate)
  let shared = 0
  for (const tag of draftTags) if (candidateTags.has(tag)) shared++
  return shared
}

function titlesPair(draft, candidate) {
  return jaccard(tokenize(draft?.title), tokenize(candidate?.title)) >= MIN_TITLE_JACCARD
}

function isEligibleTarget(draft, candidate) {
  if (!candidate || candidate.status !== TARGET_STATUS) return false
  if (candidate.type !== draft.type) return false
  if (candidate.slug === draft.slug) return false
  if (isCapabilityMatrixEntry(candidate)) return false
  if (featureKeysConflict(draft, candidate)) return false
  return true
}

/**
 * @param {Array<object>} entries - catalog entries
 * @returns {Array<object>} entries whose status is exactly 'draft'
 */
export function selectDraftEntries(entries = []) {
  return (Array.isArray(entries) ? entries : [])
    .filter((e) => e && e.status === DRAFT_STATUS && PROMOTABLE_TYPES.has(e.type))
    // Item 3.6 (ADR 0025 incident note): the hand-curated capability-matrix article
    // is never promotable material — it is the trust boundary, not a draft awaiting
    // review-by-fuse. Promotion is exclusively a named admin command (Item 5), never
    // this automated selector.
    .filter((e) => !isCapabilityMatrixEntry(e))
}

/**
 * Find the best reviewed article to fold a draft into.
 * Eligible target: status === 'reviewed', same type, different slug, no
 * conflicting issue key, ≥2 shared tags AND title Jaccard ≥ 0.4.
 * Ranking: shared-tag count (descending); first match wins on ties.
 *
 * @param {object} draft
 * @param {Array<object>} entries
 * @returns {object|null} the chosen target entry, or null when the draft is novel
 */
export function selectPromotionTarget(draft, entries = []) {
  if (!draft) return null
  const draftTags = lowerTagSet(draft)
  if (draftTags.size === 0) return null

  let best = null
  let bestScore = 0
  for (const candidate of (Array.isArray(entries) ? entries : [])) {
    // Item 3.6 (ADR 0025 incident note): this is the exact "target" role the
    // incident abused — a draft merged INTO the capability article's slug, which
    // was then flipped to reviewed. A capability-matrix entry is never a fold-into
    // target, reviewed or not.
    if (!isEligibleTarget(draft, candidate)) continue
    const shared = sharedTagCount(draftTags, candidate)
    if (shared < MIN_SHARED_TAGS || !titlesPair(draft, candidate)) continue
    if (shared > bestScore) {
      bestScore = shared
      best = candidate
    }
  }
  return best
}

/**
 * @param {Array<object>} entries
 * @returns {Array<{draft: object, target: object|null}>}
 */
export function planPromotions(entries = []) {
  return selectDraftEntries(entries).map((draft) => ({
    draft,
    target: selectPromotionTarget(draft, entries),
  }))
}
