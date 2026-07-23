// Task 15 (Increment 3, "Route structural gate failures by ownership") — pure
// unit tests for gateRouter.mjs's classification and rewrite-request builder.
// No fs/path, no temp dirs — every input here is synthetic plain data, mirroring
// coverageValidator.test.mjs's own style (the module under test recomputes
// nothing from disk).

import { describe, it, expect } from 'vitest'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { computeRewriteRequestId } from '../../lib/pipeline/progressPlanningStage.mjs'
import { classifyGateViolations, buildShardRewriteRequests, MAX_GATE_ROUNDS_PER_SHARD } from '../../lib/coverage-contract/gateRouter.mjs'

const U_LIB_1 = 'scenario-01--Library-Report--authoring'
const U_LIB_2 = 'scenario-02--Library-Report--authoring'
const U_BIWEB = 'scenario-01--BIWeb-Document--view'

function progressLayout() {
  return {
    shards: [
      { id: 'library-01', family: 'Library', unit_ids: [U_LIB_1, U_LIB_2], text: 'library-01 canonical text\n' },
      { id: 'biweb-01', family: 'BIWeb', unit_ids: [U_BIWEB], text: 'biweb-01 canonical text\n' },
    ],
  }
}

describe('classifyGateViolations', () => {
  it('routes a missing_check violation to its owning shard as a shardDefect', () => {
    const violations = [{ kind: 'missing_check', detail: { unit_id: U_LIB_1, check_id: 'chk-1' } }]
    const result = classifyGateViolations(violations, progressLayout())
    expect(result.shardDefects).toEqual([{ kind: 'missing_check', detail: { unit_id: U_LIB_1, check_id: 'chk-1' }, shardId: 'library-01' }])
    expect(result.sourceBlockers).toEqual([])
    expect(result.internalDefects).toEqual([])
  })

  it('routes wrong_fixture, bad_dependency, missing_unit, and projection_parity violations to their owning shard', () => {
    const violations = [
      { kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' } },
      { kind: 'bad_dependency', detail: { unit_id: U_LIB_2, expected: '(none)', actual: 'x (fixture)' } },
      { kind: 'missing_unit', detail: { unit_id: U_BIWEB } },
      { kind: 'projection_parity', detail: { reason: 'duplicate_check', unit_id: U_LIB_1, check_id: 'chk-9' } },
    ]
    const result = classifyGateViolations(violations, progressLayout())
    expect(result.shardDefects).toHaveLength(4)
    expect(result.shardDefects.map((v) => v.shardId)).toEqual(['library-01', 'library-01', 'biweb-01', 'library-01'])
    expect(result.sourceBlockers).toEqual([])
    expect(result.internalDefects).toEqual([])
  })

  it('classifies unresolved_oracle as a source blocker, never a shard defect', () => {
    const violations = [{ kind: 'unresolved_oracle', detail: { source_scenario_id: 'scenario-01' } }]
    const result = classifyGateViolations(violations, progressLayout())
    expect(result.sourceBlockers).toEqual(violations)
    expect(result.shardDefects).toEqual([])
    expect(result.internalDefects).toEqual([])
  })

  it('classifies an aggregate-only count_mismatch (no unit_id) as an internal defect', () => {
    const violations = [{ kind: 'count_mismatch', detail: { of: 'checks', expected: 3, actual: 2 } }]
    const result = classifyGateViolations(violations, progressLayout())
    expect(result.internalDefects).toEqual(violations)
    expect(result.shardDefects).toEqual([])
    expect(result.sourceBlockers).toEqual([])
  })

  it('classifies a unit-scoped violation naming a unit no shard in this layout owns as an internal defect (never silently misrouted)', () => {
    const violations = [{ kind: 'missing_check', detail: { unit_id: 'scenario-99--Ghost-Surface--view', check_id: 'chk-x' } }]
    const result = classifyGateViolations(violations, progressLayout())
    expect(result.internalDefects).toEqual(violations)
    expect(result.shardDefects).toEqual([])
  })

  it('classifies exhaustively and preserves original violation content alongside the added shardId', () => {
    const violations = [
      { kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' } },
      { kind: 'unresolved_oracle', detail: { source_scenario_id: 'scenario-02' } },
      { kind: 'count_mismatch', detail: { of: 'browser_units', expected: 2, actual: 3 } },
    ]
    const result = classifyGateViolations(violations, progressLayout())
    expect(result.shardDefects).toHaveLength(1)
    expect(result.sourceBlockers).toHaveLength(1)
    expect(result.internalDefects).toHaveLength(1)
    expect(result.shardDefects[0].kind).toBe('wrong_fixture')
    expect(result.shardDefects[0].detail).toEqual({ unit_id: U_LIB_1, expected: 'A', actual: 'B' })
  })

  it('never mutates its inputs', () => {
    const violations = [{ kind: 'missing_check', detail: { unit_id: U_LIB_1, check_id: 'chk-1' } }]
    const layout = progressLayout()
    const violationsBefore = JSON.parse(JSON.stringify(violations))
    const layoutBefore = JSON.parse(JSON.stringify(layout))
    classifyGateViolations(violations, layout)
    expect(violations).toEqual(violationsBefore)
    expect(layout).toEqual(layoutBefore)
  })

  it('returns empty buckets for an empty violations array', () => {
    expect(classifyGateViolations([], progressLayout())).toEqual({ shardDefects: [], sourceBlockers: [], internalDefects: [] })
  })
})

// Task 15 post-review fix note: buildShardRewriteRequests now returns
// `{ requests, exhausted }` (was a flat array) — `exhausted` is Critical 1's
// per-shard GATE-ROUND cap escalation; `requests` entries now also carry
// `requestedBy: 'gate'` (Important 2's origin marker) and are scoped to the
// GATE-origin round counter/active-request lookup only (never review-origin).
describe('buildShardRewriteRequests', () => {
  it('groups multiple shardDefects for the SAME shard into ONE rewrite request, scoped to only the violating units', () => {
    const layout = progressLayout()
    const shardDefects = [
      { kind: 'wrong_fixture', detail: { unit_id: U_LIB_2, expected: 'A', actual: 'B' }, shardId: 'library-01' },
      { kind: 'missing_check', detail: { unit_id: U_LIB_1, check_id: 'chk-1' }, shardId: 'library-01' },
    ]
    const { requests, exhausted } = buildShardRewriteRequests(shardDefects, layout, [])
    expect(exhausted).toEqual([])
    expect(requests).toHaveLength(1)
    const [req] = requests
    expect(req.shardId).toBe('library-01')
    // sorted in the SHARD's own order [U_LIB_1, U_LIB_2], not violation-array order
    expect(req.allowedUnitIds).toEqual([U_LIB_1, U_LIB_2])
    expect(req.feedback).toContain('wrong_fixture')
    expect(req.feedback).toContain('missing_check')
    expect(req.feedback).toContain('non-waivable')
    expect(req.baseShardSha256).toBe(sha256Bytes(layout.shards[0].text))
    expect(req.reviewRound).toBe(1)
    expect(req.isNew).toBe(true)
    expect(req.requestedBy).toBe('gate')
    expect(req.requestId).toBe(computeRewriteRequestId({
      shardId: 'library-01', allowedUnitIds: req.allowedUnitIds, feedback: req.feedback, reviewRound: 1, baseShardSha256: req.baseShardSha256,
    }))
  })

  it('builds one independent request per affected shard when defects span multiple shards', () => {
    const layout = progressLayout()
    const shardDefects = [
      { kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' },
      { kind: 'missing_unit', detail: { unit_id: U_BIWEB }, shardId: 'biweb-01' },
    ]
    const { requests } = buildShardRewriteRequests(shardDefects, layout, [])
    expect(requests.map((r) => r.shardId).sort()).toEqual(['biweb-01', 'library-01'])
  })

  it('reuses an ALREADY-ACTIVE GATE-origin request for the shard\'s current digest instead of minting a new one — the identity stays stable across repeated calls', () => {
    const layout = progressLayout()
    const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' }]

    const first = buildShardRewriteRequests(shardDefects, layout, []).requests
    expect(first[0].isNew).toBe(true)

    const persistedEvent = {
      kind: 'review_rewrite_requested', shard_id: 'library-01', request_id: first[0].requestId,
      allowed_unit_ids: first[0].allowedUnitIds, feedback: first[0].feedback,
      review_round: first[0].reviewRound, base_shard_sha256: first[0].baseShardSha256,
      requested_by: 'gate',
    }

    // A second call against the SAME (unresolved) shard content, now with that
    // event on record, must reuse the SAME requestId — never mint a fresh one.
    // Minting a fresh id on every call would silently reset the planner's own
    // per-requestId attempt budget on every resume (the exact unbounded-loop
    // failure mode this task closes).
    const second = buildShardRewriteRequests(shardDefects, layout, [persistedEvent]).requests
    expect(second[0].isNew).toBe(false)
    expect(second[0].requestId).toBe(first[0].requestId)
    expect(second[0].allowedUnitIds).toEqual(first[0].allowedUnitIds)
    expect(second[0].feedback).toBe(first[0].feedback)
    expect(second[0].reviewRound).toBe(first[0].reviewRound)
    expect(second[0].requestedBy).toBe('gate')
  })

  it('never reuses a REVIEW-origin event as if it were an active gate request, even when shard + digest match', () => {
    const layout = progressLayout()
    const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' }]
    const reviewEvent = {
      kind: 'review_rewrite_requested', shard_id: 'library-01', request_id: 'review-request-id',
      allowed_unit_ids: [U_LIB_1], feedback: 'review feedback', review_round: 1,
      base_shard_sha256: sha256Bytes(layout.shards[0].text), requested_by: 'review',
    }
    const { requests } = buildShardRewriteRequests(shardDefects, layout, [reviewEvent])
    expect(requests[0].isNew).toBe(true)
    expect(requests[0].requestId).not.toBe('review-request-id')
    expect(requests[0].reviewRound).toBe(1) // gate's OWN round counter — the review event never counts
  })

  it('a shard whose canonical bytes changed since the last recorded GATE round computes a FRESH round, independent of the stale one', () => {
    const layout = progressLayout()
    const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' }]

    const staleEvent = {
      kind: 'review_rewrite_requested', shard_id: 'library-01', request_id: 'stale-request-id',
      allowed_unit_ids: [U_LIB_1], feedback: 'stale feedback',
      review_round: 1, base_shard_sha256: 'not-the-current-digest', requested_by: 'gate',
    }

    const { requests } = buildShardRewriteRequests(shardDefects, layout, [staleEvent])
    expect(requests[0].isNew).toBe(true)
    expect(requests[0].requestId).not.toBe('stale-request-id')
    // One prior GATE round on record means this fresh request is round 2.
    expect(requests[0].reviewRound).toBe(2)
  })

  it('never mutates its inputs', () => {
    const layout = progressLayout()
    const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' }]
    const layoutBefore = JSON.parse(JSON.stringify(layout))
    const defectsBefore = JSON.parse(JSON.stringify(shardDefects))
    buildShardRewriteRequests(shardDefects, layout, [])
    expect(layout).toEqual(layoutBefore)
    expect(shardDefects).toEqual(defectsBefore)
  })

  it('returns empty requests/exhausted for empty shardDefects', () => {
    expect(buildShardRewriteRequests([], progressLayout(), [])).toEqual({ requests: [], exhausted: [] })
  })

  // Critical 1 (post-review fix): the per-shard GATE-ROUND cap that closes the
  // digest-drift unbounded loop — a planner-unfixable defect (e.g. a check_id
  // the manifest itself declares twice) still lets the planner "successfully"
  // promote an edit (Setup text changes; the Checks section is manifest-owned
  // and immutable to the planner) without ever clearing the defect, so the
  // digest keeps drifting and every gate check re-enters "mint a fresh round"
  // forever — one planner spawn burned per cycle, unbounded.
  describe('gate-round cap (Critical 1)', () => {
    it('escalates to exhausted once a shard already has MAX_GATE_ROUNDS_PER_SHARD prior GATE rounds recorded, even though the current digest has no active request', () => {
      const layout = progressLayout()
      const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' }]
      const priorGateEvents = Array.from({ length: MAX_GATE_ROUNDS_PER_SHARD }, (_, i) => ({
        kind: 'review_rewrite_requested', shard_id: 'library-01', request_id: `prior-gate-${i + 1}`,
        allowed_unit_ids: [U_LIB_1], feedback: `round ${i + 1}`, review_round: i + 1,
        base_shard_sha256: `stale-digest-${i + 1}`, requested_by: 'gate',
      }))

      const { requests, exhausted } = buildShardRewriteRequests(shardDefects, layout, priorGateEvents)
      expect(requests).toEqual([])
      expect(exhausted).toHaveLength(1)
      expect(exhausted[0].shardId).toBe('library-01')
      expect(exhausted[0].gateRounds).toBe(MAX_GATE_ROUNDS_PER_SHARD)
      expect(exhausted[0].defects).toEqual(shardDefects)
    })

    it('does NOT escalate when the shard has fewer than MAX_GATE_ROUNDS_PER_SHARD prior gate rounds', () => {
      const layout = progressLayout()
      const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' }]
      const priorGateEvents = Array.from({ length: MAX_GATE_ROUNDS_PER_SHARD - 1 }, (_, i) => ({
        kind: 'review_rewrite_requested', shard_id: 'library-01', request_id: `prior-gate-${i + 1}`,
        allowed_unit_ids: [U_LIB_1], feedback: `round ${i + 1}`, review_round: i + 1,
        base_shard_sha256: `stale-digest-${i + 1}`, requested_by: 'gate',
      }))

      const { requests, exhausted } = buildShardRewriteRequests(shardDefects, layout, priorGateEvents)
      expect(exhausted).toEqual([])
      expect(requests).toHaveLength(1)
      expect(requests[0].reviewRound).toBe(MAX_GATE_ROUNDS_PER_SHARD)
    })

    it('does NOT escalate when the prior rounds are REVIEW-origin, even if there are MAX_GATE_ROUNDS_PER_SHARD+ of them for the same shard (Important 2)', () => {
      const layout = progressLayout()
      const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' }]
      const priorReviewEvents = Array.from({ length: MAX_GATE_ROUNDS_PER_SHARD + 2 }, (_, i) => ({
        kind: 'review_rewrite_requested', shard_id: 'library-01', request_id: `prior-review-${i + 1}`,
        allowed_unit_ids: [U_LIB_1], feedback: `round ${i + 1}`, review_round: i + 1,
        base_shard_sha256: `stale-digest-${i + 1}`, requested_by: 'review',
      }))

      const { requests, exhausted } = buildShardRewriteRequests(shardDefects, layout, priorReviewEvents)
      expect(exhausted).toEqual([])
      expect(requests).toHaveLength(1)
      expect(requests[0].reviewRound).toBe(1) // gate's OWN round counter starts fresh
      expect(requests[0].requestedBy).toBe('gate')
    })

    it('escalation is per-shard — an unaffected shard with its own defect still dispatches normally', () => {
      const layout = progressLayout()
      const exhaustedShardEvents = Array.from({ length: MAX_GATE_ROUNDS_PER_SHARD }, (_, i) => ({
        kind: 'review_rewrite_requested', shard_id: 'library-01', request_id: `prior-gate-${i + 1}`,
        allowed_unit_ids: [U_LIB_1], feedback: `round ${i + 1}`, review_round: i + 1,
        base_shard_sha256: `stale-digest-${i + 1}`, requested_by: 'gate',
      }))
      const shardDefects = [
        { kind: 'wrong_fixture', detail: { unit_id: U_LIB_1, expected: 'A', actual: 'B' }, shardId: 'library-01' },
        { kind: 'missing_unit', detail: { unit_id: U_BIWEB }, shardId: 'biweb-01' },
      ]
      const { requests, exhausted } = buildShardRewriteRequests(shardDefects, layout, exhaustedShardEvents)
      expect(exhausted.map((e) => e.shardId)).toEqual(['library-01'])
      expect(requests.map((r) => r.shardId)).toEqual(['biweb-01'])
    })
  })

  it('throws a descriptive typed error (not a raw TypeError) when a shardDefect names a shardId absent from progressLayout', () => {
    const layout = { shards: [] }
    const shardDefects = [{ kind: 'wrong_fixture', detail: { unit_id: 'x' }, shardId: 'ghost-01' }]
    expect(() => buildShardRewriteRequests(shardDefects, layout, [])).toThrow(/ghost-01/)
  })
})
