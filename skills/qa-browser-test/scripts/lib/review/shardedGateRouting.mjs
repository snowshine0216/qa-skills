// skills/qa-browser-test/scripts/lib/review/shardedGateRouting.mjs
// Slice 3 of the runStage.mjs decomposition (see
// docs/2026-07-27-qa-browser-test-runstage-decomposition/). Relocated verbatim
// from runStage.mjs: Task 15's "route structural gate failures by ownership" —
// routeShardedGateViolation classifies a coverage-gate violation by ownership
// (shard-fixable rewrite vs. an unroutable source-blocker/internal-defect/
// gate-round-exhausted STOP) and stopOnUnroutableGateViolation persists the
// latter. Only reached once review/coverageGate.mjs's runCoverageGate has
// found a violation AND the progress store is genuinely canonical/sharded —
// review/reviewStage.mjs's runReview is the sole caller.
import { join } from 'node:path'
import { writeJson, nowIso } from '../../../../../lib/json-io.mjs'
import { debugAppend, formatProblemEntry } from '../run-context/debugLog.mjs'
import { resetStage, saveState } from '../run-context/workflowState.mjs'
import { readEvents, appendReviewRewriteRequestedEvent } from '../unit-commit/eventsLogger.mjs'
import { classifyGateViolations, buildShardRewriteRequests, MAX_GATE_ROUNDS_PER_SHARD } from '../coverage-contract/gateRouter.mjs'

// ── Task 15 (Increment 3, "Route structural gate failures by ownership") ────
//
// Only reached when progress is genuinely canonical/sharded — validateCanonicalProgress
// has ALREADY proven every manifest-owned field and the header valid by this point
// (readProgressOrNull -> progressRepository.readProgress -> progressStore.
// validateCanonicalProgress; a structural/parity defect there throws its own typed
// PROGRESS_* error before this ever runs — "repository duplicate/membership failures
// occur BEFORE coverageValidator runs"). coverageValidator.validateProjection is its
// OWN independent re-derivation on top of that (see coverageValidator.mjs's module
// comment: "a bug in the renderer and a bug in the validator can never silently
// cancel out") — this function is what happens when THAT still finds a violation.
//
// classifyGateViolations (gateRouter.mjs) buckets every violation by ownership:
//   - shardDefects    -> a SCOPED planner rewrite request, persisted the SAME way
//                        shardedReviewStage.mjs's own review-FAIL rewrites are
//                        (appendReviewRewriteRequestedEvent, tagged
//                        `requestedBy: 'gate'`) and picked up by the SAME wave
//                        machine (progressPlanningStage.runProgressPlanningStage, via
//                        testPlanRewriteRequests.mjs's loadPendingRewriteRequests) on the
//                        next test_plan dispatch. The ONLY bucket that may ever consume
//                        PLANNER retry budget.
//
//                        This is what closes the v2 reset<->no-op loop: the OLD
//                        handleGateViolation reset test_plan/review unconditionally
//                        with NO rewriteRequests ever recorded for a sharded run — the
//                        wave machine saw every shard already-promoted (not pristine,
//                        so not in the base wave) and no active rewriteRequests (so
//                        nothing in the rewrite wave either), and completed as a
//                        silent no-op WITHOUT ever dispatching a fix or burning an
//                        attempt. The SAME violation then re-fired on every resume,
//                        forever, with the reset never actually bounded by anything.
//
//                        A SECOND, narrower loop survives that first fix alone: a
//                        planner-UNFIXABLE shard defect (e.g. a check_id the
//                        manifest itself declares twice for one unit — Checks is
//                        manifest-owned/immutable to the planner) still lets the
//                        planner "successfully" promote an edit (Setup text
//                        changes; the defect cannot) — the digest drifts, every
//                        gate re-check looks like a brand-new occurrence, and a
//                        fresh requestId/round would be minted forever, one
//                        planner spawn per cycle, never converging. gateRouter.
//                        mjs's buildShardRewriteRequests closes THIS one too — a
//                        per-shard GATE-round cap (MAX_GATE_ROUNDS_PER_SHARD,
//                        independent of shardedReviewStage.mjs's own review-round
//                        cap — see the origin-marker note below). Once a shard's
//                        `exhausted` entry comes back non-empty, this function
//                        escalates it into the SAME STOP path as
//                        sourceBlockers/internalDefects below — never a 4th
//                        dispatch.
//   - sourceBlockers / internalDefects -> STOP. Neither is fixable by any shard
//                        rewrite (a source blocker lives in the ORIGINAL QA plan
//                        text; an internal defect names no unit at all, or a unit
//                        this progress layout does not recognize — both point at a
//                        bug upstream of the projection, not a planner-fixable prose
//                        defect). Written to gate_block.json and thrown as a typed,
//                        non-retried Error — never auto-retried, mirroring
//                        dispatchShardedReview's `blocked` outcome for a header FAIL.
//                        A shard whose gate-round budget is exhausted (above) STOPs
//                        through this exact same path too.
//
// Origin marker (Task 15 post-review fix, Important 2): a gate-driven rewrite is
// persisted via the SAME `review_rewrite_requested` event kind shardedReviewStage.
// mjs's own review-FAIL rewrites use (progressPlanningStage.mjs's
// persistRewriteRequestEvents is the ONLY path able to re-dispatch an
// already-promoted shard through the wave machine, for either origin) — but every
// event now carries `requested_by: 'gate'`, and unit-commit/rewriteRequestEvents.
// mjs's shared round-counting helpers filter by it. gateRouter.mjs's own
// MAX_GATE_ROUNDS_PER_SHARD cap and shardedReviewStage.mjs's MAX_REVIEW_ROUNDS_PER_SHARD
// cap are therefore fully independent: a gate-driven round never consumes a
// review round, and vice versa (see gateRouter.test.mjs's and
// shardedReviewStage.test.mjs's origin-scoping tests). The PLANNER attempt budget
// (`planner_rewrite_dispatched` events keyed on requestId, MAX_PLANNER_ATTEMPTS)
// was always independent of both and stays so — it is what bounds each
// INDIVIDUAL gate round's own retries; MAX_GATE_ROUNDS_PER_SHARD is what bounds
// the TOTAL NUMBER of gate rounds a shard may ever go through before escalating.
export async function routeShardedGateViolation(state, opts, gate, progress) {
  const { task, run } = state
  const runDir = opts.runDir
  const { shardDefects, sourceBlockers, internalDefects } = classifyGateViolations(gate.violations, progress)

  if (sourceBlockers.length > 0 || internalDefects.length > 0) {
    return await stopOnUnroutableGateViolation(runDir, { sourceBlockers, internalDefects })
  }

  const events = await readEvents(runDir)
  const { requests, exhausted } = buildShardRewriteRequests(shardDefects, progress, events)

  if (exhausted.length > 0) {
    return await stopOnUnroutableGateViolation(runDir, { sourceBlockers: [], internalDefects: [], exhaustedShardRounds: exhausted })
  }

  for (const r of requests) {
    if (!r.isNew) continue
    await appendReviewRewriteRequestedEvent(runDir, {
      requestId: r.requestId, shardId: r.shardId, allowedUnitIds: r.allowedUnitIds,
      feedback: r.feedback, reviewRound: r.reviewRound, baseShardSha256: r.baseShardSha256,
      requestedBy: r.requestedBy, timestamp: nowIso(),
    })
  }

  await debugAppend(runDir, formatProblemEntry(nowIso(),
    `coverage gate violation (${gate.violations.length} violation(s)) routed to ${requests.length} shard(s): ${requests.map((r) => r.shardId).join(', ')}`,
    'Scoped rewrite request(s) recorded — the next test_plan wave dispatches ONLY the affected shard(s) and consumes planner retry budget, never a whole-document reset.',
  ))

  let resetTask = resetStage(task, 'test_plan')
  resetTask = resetStage(resetTask, 'review')
  await saveState({ ...state, task: resetTask, run })
  return { ...state, task: resetTask, run }
}

// I/O: persist a non-waivable, non-retried STOP for gate violations that name no
// shard able to own the fix (a source blocker: the SOURCE plan itself needs a human
// edit; an internal defect: an unexplained aggregate-only mismatch or a unit this
// progress layout does not recognize — a manifest-freeze/scaffold bug, not a
// planner-fixable prose defect) OR for a shard whose GATE-round budget is exhausted
// (a defect the planner has proven, MAX_GATE_ROUNDS_PER_SHARD times, it cannot fix —
// see routeShardedGateViolation's Critical-1 note). Mirrors dispatchShardedReview's
// `review_block.json` audit-record-then-throw shape for a header FAIL. Never touches
// task/run — nothing is reset, so a re-invocation of this stage hits the identical
// STOP again rather than silently retrying something that can never be fixed by
// another planner pass.
async function stopOnUnroutableGateViolation(runDir, { sourceBlockers, internalDefects, exhaustedShardRounds = [] }) {
  const classification = sourceBlockers.length > 0
    ? 'source_blocker'
    : internalDefects.length > 0
      ? 'internal_defect'
      : 'gate_round_exhausted'
  await writeJson(join(runDir, 'gate_block.json'), {
    classification, sourceBlockers, internalDefects, exhaustedShardRounds, timestamp: nowIso(),
  })
  await debugAppend(runDir, formatProblemEntry(nowIso(),
    `coverage gate violation cannot be routed to any shard (${classification}: ${sourceBlockers.length} source blocker(s), ${internalDefects.length} internal defect(s), ${exhaustedShardRounds.length} shard(s) exhausted their gate-round budget)`,
    'Non-waivable and never auto-retried. Resolve the underlying source plan or manifest/scaffold defect before re-running. See gate_block.json.',
  ))
  throw new Error(
    `gate_blocked: coverage gate violation cannot be fixed by any shard rewrite (${classification}) — ` +
    `${sourceBlockers.length} source blocker(s), ${internalDefects.length} internal defect(s), ` +
    `${exhaustedShardRounds.length} shard(s) exhausted their ${MAX_GATE_ROUNDS_PER_SHARD}-round gate-fix budget. See gate_block.json.`
  )
}
