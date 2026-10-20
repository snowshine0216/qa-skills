// Pure: shared interpretation of `review_rewrite_requested` events
// (eventsLogger.mjs's appendReviewRewriteRequestedEvent) — the single source
// of truth shardedReviewStage.mjs (origin: 'review'),
// coverage-contract/gateRouter.mjs (origin: 'gate'), and
// pipeline/progressApprovalStage.mjs (origin: 'user' — Task 16) all use to
// count rounds and detect an already-active request for a shard's CURRENT
// digest.
//
// Consolidated here (Task 15 post-review fix, Important 2) after
// gateRouter.mjs's initial version duplicated these three functions from
// shardedReviewStage.mjs — see task-15-report.md's "Important 2" evidence
// section for why: without an origin-scoped counter, a gate-driven rewrite
// (there to fix a structural defect coverageValidator.mjs found) and a
// review-driven rewrite (there because a qualitative reviewer FAILed the
// shard) shared ONE `review_rewrite_requested` event kind and ONE unscoped
// count — a gate round silently consumed one of the shard's 3 genuine
// qualitative-review rounds, and vice versa. Task 16 added a THIRD origin,
// 'user' (a human operator's approval-gate feedback), for the identical
// reason — see progressApprovalStage.mjs's own module doc comment for why
// 'user'-origin rounds are deliberately never capped.
//
// `requested_by` ('gate' | 'review' | 'user') is the origin marker
// eventsLogger.mjs's appendReviewRewriteRequestedEvent now persists. A
// missing `requested_by` (every event persisted before Task 15 shipped)
// defaults to 'review' — shardedReviewStage.mjs's rewrite requests are the
// ONLY kind that existed before gate routing shipped, so treating an
// unmarked event as review-origin preserves every pre-existing round count
// exactly (no migration needed — plan-shared-context.md's "no live runs"
// note applies here too).

function originOf(event) {
  return event.requested_by ?? 'review'
}

/**
 * Pure: every prior `review_rewrite_requested` event recorded for `shardId`,
 * scoped to `origin` ('gate' | 'review' | 'user') — the per-shard round
 * counter each origin's own budget (shardedReviewStage.mjs's
 * MAX_REVIEW_ROUNDS_PER_SHARD / gateRouter.mjs's MAX_GATE_ROUNDS_PER_SHARD;
 * 'user' has no cap — see progressApprovalStage.mjs) is checked against.
 */
export function countRewriteRoundsFor(events, shardId, origin) {
  return (events || []).filter((e) => e.kind === 'review_rewrite_requested' && e.shard_id === shardId && originOf(e) === origin).length
}

/**
 * Pure: the `review_rewrite_requested` event (if any), of the given `origin`,
 * already issued for `shardId` against its CURRENT `baseShardSha256` — i.e. a
 * rewrite request that still applies because the shard has not changed since.
 * Scoped by origin so a gate-driven request and a review-driven request that
 * happen to share a digest are never confused for each other.
 */
export function findActiveRewriteEvent(events, shardId, baseShardSha256, origin, presentationSha256) {
  return (events || []).find((e) =>
    e.kind === 'review_rewrite_requested' && e.shard_id === shardId
    && e.base_shard_sha256 === baseShardSha256 && originOf(e) === origin
    && (e.rewrite_target !== 'description' || !presentationSha256 || e.base_presentation_sha256 === presentationSha256))
}

/**
 * Pure: reconstruct the raw rewriteRequest shape from an already-persisted
 * `review_rewrite_requested` event, including its origin.
 */
export function rewriteRequestFromEvent(event) {
  if (event.rewrite_target !== undefined && !['setup', 'description'].includes(event.rewrite_target)) throw new Error('CHECKPOINT_REWRITE_TARGET_INVALID')
  return {
    requestId: event.request_id, shardId: event.shard_id, allowedUnitIds: event.allowed_unit_ids,
    feedback: event.feedback, reviewRound: event.review_round, baseShardSha256: event.base_shard_sha256,
    requestedBy: originOf(event),
    ...(event.rewrite_target ? { rewriteTarget: event.rewrite_target } : {}),
    ...(event.check_ids ? { checkIds: event.check_ids } : {}),
    ...(event.base_presentation_sha256 ? { basePresentationSha256: event.base_presentation_sha256 } : {}),
  }
}
