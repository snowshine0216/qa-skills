// Pure module: single source of truth for excluding hand-curated capability-matrix
// articles from every automated merge/fuse/promote selection path (Item 3.6, ADR 0025).
//
// WHY this exists: commit d65b4497 fused knowledge/domain/capability-matrix-advanced-sort.md
// — a single-capability, hand-curated trust boundary tagged `capability-matrix` — into the
// narratives of three unrelated QA features (BCIN-8729 + BCIN-8038 + BCIN-8337). strategy-
// knowledge `promote` (auto-run in qa-plan-orchestrator Phase 0) ran an LLM fuse that fires
// for any same-type draft sharing tags; the article's broad tags made it a fuse magnet, and
// the fuse flipped it to `status: reviewed` — which is how a machine-merged article bypassed
// human review. isCapabilityMatrixEntry is the one gate every target/incoming/duplicate/
// archive selection site must consult so that incident cannot recur through any path.

const CAPABILITY_MATRIX_TAG = 'capability-matrix'

/**
 * @param {{ tags?: unknown }|null|undefined} entry - a catalog entry or parsed frontmatter
 * @returns {boolean} true when entry.tags includes 'capability-matrix' (case/whitespace-insensitive)
 */
export function isCapabilityMatrixEntry(entry) {
  if (!entry || !Array.isArray(entry.tags)) return false
  return entry.tags.some((tag) => String(tag).toLowerCase().trim() === CAPABILITY_MATRIX_TAG)
}

/**
 * Format the exact promote skip line for a capability-matrix-tagged draft
 * (Item 3.6 required message — never fused, never auto-flipped).
 *
 * @param {{ type?: string, slug?: string, body_path?: string }} entry
 * @returns {string}
 */
export function formatPromoteSkipMessage(entry) {
  const path = entry?.body_path || `${entry?.type}/${entry?.slug}.md`
  return `PROMOTE_SKIP_CAPABILITY_MATRIX: ${path} is a hand-curated capability article — excluded from promote (never fused, never auto-flipped)`
}

export { CAPABILITY_MATRIX_TAG }
