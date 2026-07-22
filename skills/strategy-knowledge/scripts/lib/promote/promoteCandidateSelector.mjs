// Pure module: selects draft articles to promote and, for each, the best
// existing reviewed article to refactor it into. No fs, no LLM, no env.
//
// Promotion lifecycle (Fix 1): a draft is either
//   * refactored INTO a related reviewed article (same type + ≥1 shared tag), or
//   * promoted standalone to reviewed when no related article exists (novel draft).
// This module only computes the pairing; I/O and LLM dispatch live in promote.mjs.

import { isCapabilityMatrixEntry } from '../capability-guard/capabilityMatrixGuard.mjs'

const DRAFT_STATUS = 'draft'
const TARGET_STATUS = 'reviewed'
// cross_functional articles are the XF reservoir: Phase 4.5 consumes them as
// drafts by design, so promotion must never flip or merge them.
const PROMOTABLE_TYPES = new Set(['domain', 'operational'])

const lowerTagSet = (entry) =>
  new Set((Array.isArray(entry?.tags) ? entry.tags : []).map((t) => String(t).toLowerCase()))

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
 * Eligible target: status === 'reviewed', same type, different slug, ≥1 shared tag.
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
    if (!candidate || candidate.status !== TARGET_STATUS) continue
    if (candidate.type !== draft.type) continue
    if (candidate.slug === draft.slug) continue
    // Item 3.6 (ADR 0025 incident note): this is the exact "target" role the
    // incident abused — a draft merged INTO the capability article's slug, which
    // was then flipped to reviewed. A capability-matrix entry is never a fold-into
    // target, reviewed or not.
    if (isCapabilityMatrixEntry(candidate)) continue
    const candidateTags = lowerTagSet(candidate)
    let shared = 0
    for (const tag of draftTags) if (candidateTags.has(tag)) shared++
    if (shared > bestScore) {
      bestScore = shared
      best = candidate
    }
  }
  return bestScore >= 1 ? best : null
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
