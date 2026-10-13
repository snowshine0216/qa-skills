import { expect, test } from 'vitest'
import { createEvidenceStore } from '../../../evidence/store.mjs'
import { reviewWeeklyAlignment, readWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { draftFixture, reviewRequest } from './fixtures/draft.mjs'

test('exact paired report review survives fresh reload and replay without approving send, usefulness or source outcomes', async () => {
  const f = await draftFixture()
  try {
    const input = reviewRequest(f.draft)
    const accepted = await reviewWeeklyAlignment(input, { store: f.store })
    expect(accepted).toMatchObject({ exitCode: 0, review: { state: 'accepted', reviewedAt: input.reviewedAt, binding: input.binding } })
    const store = createEvidenceStore({ fixtureRoot: f.root })
    const read = await readWeeklyAlignment({ id: f.draft.id }, { store })
    expect(read.review.state).toBe('accepted')
    const replay = await reviewWeeklyAlignment(input, { store })
    expect(replay.save.replay).toBe(true)
    expect(replay.reviewHistory).toHaveLength(1)
    expect(replay.snapshot.communication.send.state).toBe('unknown')
    expect(replay.snapshot.communication.usefulness.state).toBe('unknown')
    expect((await store.read(f.inventoryRef.id)).revisionId).toBe(f.inventoryRef.revisionId)
  } finally { f.cleanup() }
})

test.each([
  ['null reason', { reason: null }], ['empty reason', { reason: ' ' }], ['numeric reason', { reason: 10 }],
  ['wrong report bytes', { digest: 'a'.repeat(64) }], ['wrong result revision', { revisionId: 'wrong' }],
  ['wrong source binding', { binding: { sourceSetDigest: 'a'.repeat(64) } }],
  ['rejection without reason', { action: 'reject' }], ['correction without reason', { action: 'correct' }],
  ['unknown review time', { reviewedAt: 'unknown' }],
])('report review rejects %s without adding a review event', async (_, change) => {
  const f = await draftFixture()
  try {
    const result = await reviewWeeklyAlignment({ ...reviewRequest(f.draft), ...change }, { store: f.store })
    expect(result.exitCode).toBe(1)
    expect((await readWeeklyAlignment({ id: f.draft.id }, { store: f.store })).review.state).toBe('pending')
    expect((await f.store.read(f.draft.id)).history).toHaveLength(2)
  } finally { f.cleanup() }
})

test('bare Later deferral is retained pending with unknown revisit rather than invented acceptance', async () => {
  const f = await draftFixture()
  try {
    const result = await reviewWeeklyAlignment({ ...reviewRequest(f.draft), action: 'defer' }, { store: f.store })
    expect(result).toMatchObject({ exitCode: 0, review: { state: 'pending', disposition: 'deferred', revisit: { state: 'unknown' } } })
    expect(result.snapshot.communication.send.state).toBe('unknown')
  } finally { f.cleanup() }
})

test('actual report-review effort and declared shared allocation survive reload without waiving the ten-minute target', async () => {
  const f = await draftFixture()
  try {
    const ledger = { schema: 'q4-resources/v1', sourceId: 'review-ledger',
      coverage: { status: 'complete', expectedUsage: [], expectedEffort: ['review-ledger/review-one'], omissions: [] },
      effort: [{ sourceId: 'review-ledger', id: 'review-one', actor: 'fixture-steward', category: 'report-review',
        burden: 'weekly-review', attemptId: 'report-review-event', minutes: { state: 'known', value: 11,
          provenance: 'manual-log', source: 'fixture review effort log' } }],
      meters: [], usage: [], intervals: [], allocations: [{ identity: 'review-ledger/review-one',
        source: 'Declared shared report view', shares: [{ viewId: 'paired-weekly-detail', share: 1 }] }] }
    const accepted = await reviewWeeklyAlignment({ ...reviewRequest(f.draft), reviewResources: ledger }, { store: f.store })
    expect(accepted.exitCode).toBe(0)
    const read = await readWeeklyAlignment({ id: f.draft.id }, { store: f.store })
    expect(read.review.reviewResources).toEqual(ledger)
    expect(read.review.resourceProjection.effort.personMinutes).toBe(11)
    expect(read.review.resourceProjection.effort.burdens[0]).toMatchObject({ assessment: 'over-target', targetMinutes: 10, waiver: false })
    expect(read.review.resourceProjection.effort.entries).toHaveLength(1)
    expect(read.snapshot.communication.usefulness.state).toBe('unknown')
  } finally { f.cleanup() }
})
