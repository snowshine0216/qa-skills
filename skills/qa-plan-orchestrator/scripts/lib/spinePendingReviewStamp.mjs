// Item 5.5: the pending-review evidence-stamping leg of the spine
// finalization pipeline — split out of finalizeSpineContract.mjs (which
// remains the composition root, calling stampPendingReviewIfPresent as its
// last transform step). Pure — no I/O, no mutation.
//
// When `decisionContext.pendingReview` (`{slug, path}`) is set, stamp the
// spine top-level `capability_draft_pending_review` field AND every
// capability-consumed dimension/platform row plus the capability accounting
// entry with `evidence_status:'draft-pending-review'`. Both fresh
// (runPhase2_5.mjs) and refine (refine.mjs) route their evidence-preparation
// result through this ONE shared finalizer, so the spine-level marker
// cannot drift between legs (revision 13's "one shared finalization
// pipeline" applies here too). When `decisionContext.pendingReview` is
// absent (not required, no draft, or the article has since been promoted),
// any stale top-level marker a PRIOR round left on the candidate/prior
// spine is cleared rather than carried forward silently — a promoted
// article must stop being reported as pending on the very next resolution.
export function stampPendingReviewIfPresent({ spine, decisionContext, consumed }) {
  const pendingReview = decisionContext?.pendingReview ?? null
  if (!pendingReview) {
    if (spine.capability_draft_pending_review === undefined) return spine
    const { capability_draft_pending_review, ...rest } = spine
    return rest
  }
  const consumedDimIds = new Set(consumed.map((c) => c.dimensionId))
  return {
    ...spine,
    capability_draft_pending_review: { slug: pendingReview.slug, path: pendingReview.path },
    ...(Array.isArray(spine.dimensions) ? {
      dimensions: spine.dimensions.map((d) => (d && consumedDimIds.has(d.id) ? { ...d, evidence_status: 'draft-pending-review' } : d)),
    } : {}),
    ...(Array.isArray(spine.platform_matrix) ? {
      platform_matrix: spine.platform_matrix.map((e) => (e && consumedDimIds.has(`platform:${e.token}`) ? { ...e, evidence_status: 'draft-pending-review' } : e)),
    } : {}),
    ...(Array.isArray(spine.source_accounting) ? {
      source_accounting: spine.source_accounting.map((entry) => (entry?.source === 'capability_matrix' ? { ...entry, evidence_status: 'draft-pending-review' } : entry)),
    } : {}),
  }
}
