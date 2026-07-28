// skills/qa-browser-test/scripts/lib/test-plan/testPlanRewriteRequests.mjs
// The test_plan stage's rewrite-request side channel, split out of
// test-plan/testPlanStage.mjs's runTestPlan under the qa-browser-test size ratchet.
//
// It became its own module rather than staying beside its caller because the v2
// dispatch (testPlanV2Dispatch.mjs) is what consumes it: leaving it in
// testPlanStage.mjs would force that collaborator to import the driver that calls
// it, which is an import cycle — and cycles are a ratchet finding with exactly two
// baselined.

import { readEvents } from '../unit-commit/eventsLogger.mjs'

// Task 14 (Increment 3 — "Add structured per-shard qualitative review"): the
// side-channel through which the review stage's structured rewriteRequests reach
// the NEXT test_plan wave. runProgressPlanningStage's own contract is that
// rewriteRequests are always CALLER-supplied ("this stage never reads them off
// disk") — this reconstructs that caller-supplied list from the events log
// (`review_rewrite_requested`, appended by shardedReviewStage.mjs the moment a
// shard FAILs review) instead of a second, redundant persisted side file — the
// event log is already the durable, single source of truth for every rewrite
// request ever issued. Every event is included, not just ones with no matching
// `planner_rewrite_dispatched` yet: runProgressPlanningStage's own attempt
// counting (keyed per requestId) needs to see the SAME still-active request on
// every call to dispatch attempt 2, 3, ... — excluding an already-dispatched-once
// request here would silently stop it from ever being retried. Staleness
// (`baseShardSha256` no longer matching current canonical bytes, e.g. because the
// shard was already promoted) is independently re-checked by
// runProgressPlanningStage's own `activeRewritesByShardId` on every call, so
// returning the full history here is always safe.
export async function loadPendingRewriteRequests(runDir) {
  const events = await readEvents(runDir)
  return events
    .filter((e) => e.kind === 'review_rewrite_requested')
    .map((e) => ({
      requestId: e.request_id, shardId: e.shard_id, allowedUnitIds: e.allowed_unit_ids,
      feedback: e.feedback, reviewRound: e.review_round, baseShardSha256: e.base_shard_sha256,
    }))
}
