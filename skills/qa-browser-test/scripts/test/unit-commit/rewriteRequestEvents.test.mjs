// Task 15 post-review fix (Important 2) — pure unit tests for the shared
// `review_rewrite_requested` event interpretation helpers, consolidated out of
// gateRouter.mjs's initial version (which duplicated shardedReviewStage.mjs's
// own reviewRoundCountFor/findActiveRewriteEvent/rewriteRequestFromEvent).
// Both gateRouter.mjs (origin: 'gate') and shardedReviewStage.mjs (origin:
// 'review') now import this single implementation.

import { describe, it, expect } from 'vitest'
import { countRewriteRoundsFor, findActiveRewriteEvent, rewriteRequestFromEvent } from '../../lib/unit-commit/rewriteRequestEvents.mjs'

function gateEvent(shardId, sha, round) {
  return {
    kind: 'review_rewrite_requested', shard_id: shardId, base_shard_sha256: sha,
    request_id: `gate-${shardId}-${round}`, allowed_unit_ids: ['u1'], feedback: 'f',
    review_round: round, requested_by: 'gate',
  }
}
function reviewEvent(shardId, sha, round) {
  return {
    kind: 'review_rewrite_requested', shard_id: shardId, base_shard_sha256: sha,
    request_id: `review-${shardId}-${round}`, allowed_unit_ids: ['u1'], feedback: 'f',
    review_round: round, requested_by: 'review',
  }
}
// Pre-existing events (persisted before this fix) never carried requested_by at all.
function legacyEvent(shardId, sha, round) {
  return {
    kind: 'review_rewrite_requested', shard_id: shardId, base_shard_sha256: sha,
    request_id: `legacy-${shardId}-${round}`, allowed_unit_ids: ['u1'], feedback: 'f',
    review_round: round,
  }
}

describe('countRewriteRoundsFor', () => {
  it('counts only events of the given origin — gate rounds never count toward review, and vice versa', () => {
    const events = [gateEvent('s1', 'a', 1), gateEvent('s1', 'b', 2), gateEvent('s1', 'c', 3), reviewEvent('s1', 'd', 1)]
    expect(countRewriteRoundsFor(events, 's1', 'gate')).toBe(3)
    expect(countRewriteRoundsFor(events, 's1', 'review')).toBe(1)
  })

  it('treats a missing requested_by (events persisted before this fix) as review-origin', () => {
    const events = [legacyEvent('s1', 'a', 1), legacyEvent('s1', 'b', 2)]
    expect(countRewriteRoundsFor(events, 's1', 'review')).toBe(2)
    expect(countRewriteRoundsFor(events, 's1', 'gate')).toBe(0)
  })

  it('scopes by shard_id — a different shard\'s rounds never count', () => {
    const events = [gateEvent('s1', 'a', 1), gateEvent('s2', 'a', 1), gateEvent('s2', 'b', 2)]
    expect(countRewriteRoundsFor(events, 's1', 'gate')).toBe(1)
    expect(countRewriteRoundsFor(events, 's2', 'gate')).toBe(2)
  })

  it('ignores non-review_rewrite_requested events entirely', () => {
    const events = [{ kind: 'spawn', shard_id: 's1' }, gateEvent('s1', 'a', 1)]
    expect(countRewriteRoundsFor(events, 's1', 'gate')).toBe(1)
  })

  it('returns 0 for an empty or undefined events array', () => {
    expect(countRewriteRoundsFor([], 's1', 'gate')).toBe(0)
    expect(countRewriteRoundsFor(undefined, 's1', 'gate')).toBe(0)
  })
})

describe('findActiveRewriteEvent', () => {
  it('finds the event matching shard_id + digest + origin', () => {
    const events = [gateEvent('s1', 'sha-x', 1), reviewEvent('s1', 'sha-x', 1)]
    const found = findActiveRewriteEvent(events, 's1', 'sha-x', 'gate')
    expect(found.request_id).toBe('gate-s1-1')
  })

  it('never matches a different origin sharing the same shard + digest', () => {
    const events = [reviewEvent('s1', 'sha-x', 1)]
    expect(findActiveRewriteEvent(events, 's1', 'sha-x', 'gate')).toBeUndefined()
  })

  it('never matches a stale digest', () => {
    const events = [gateEvent('s1', 'sha-old', 1)]
    expect(findActiveRewriteEvent(events, 's1', 'sha-new', 'gate')).toBeUndefined()
  })

  it('treats a missing requested_by as review-origin when matching', () => {
    const events = [legacyEvent('s1', 'sha-x', 1)]
    expect(findActiveRewriteEvent(events, 's1', 'sha-x', 'review')?.request_id).toBe('legacy-s1-1')
    expect(findActiveRewriteEvent(events, 's1', 'sha-x', 'gate')).toBeUndefined()
  })
})

describe('rewriteRequestFromEvent', () => {
  it('reconstructs the raw rewriteRequest shape, carrying requestedBy through', () => {
    const event = gateEvent('s1', 'sha-x', 2)
    expect(rewriteRequestFromEvent(event)).toEqual({
      requestId: 'gate-s1-2', shardId: 's1', allowedUnitIds: ['u1'], feedback: 'f',
      reviewRound: 2, baseShardSha256: 'sha-x', requestedBy: 'gate',
    })
  })

  it('defaults requestedBy to review for a pre-existing (unmarked) event', () => {
    const event = legacyEvent('s1', 'sha-x', 1)
    expect(rewriteRequestFromEvent(event).requestedBy).toBe('review')
  })
})
