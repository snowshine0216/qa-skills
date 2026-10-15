import { expect, test } from 'vitest'
import { reviewExactRevision, readReviewedEvidence } from '../../review/workflow.mjs'
import { hasConfirmedProof } from '../../../../skills/fix-confirmation/scripts/lib/domains/review/correction.mjs'
import { setup, reviewRequest } from './fixtures.mjs'

test('steward accepts exact saved result without changing verdict or unknown resources', async () => {
  const { store, record } = await setup()
  const request = reviewRequest(record)
  const reviewed = await reviewExactRevision(request, { store, confirmationPolicy: hasConfirmedProof })
  expect(reviewed).toMatchObject({ exitCode: 0, status: 'saved', resultRevisionId: record.revisionId,
    digest: record.digest, verdict: 'confirmed', review: { state: 'accepted', reviewer: 'fixture-steward',
      reviewedAt: request.reviewedAt, revisionId: record.revisionId, digest: record.digest }, verifiedConfirmation: true })
  const fresh = await readReviewedEvidence(record.id, { store })
  expect(fresh.review.state).toBe('accepted')
  expect(fresh.snapshot.effort.state).toBe('unknown')
  expect(fresh.snapshot.usage.state).toBe('unknown')
  expect((await store.read(record.id, { revision: record.revisionId })).snapshot.review.state).toBe('pending')
})

test.each([
  ['wrong digest', { digest: '0'.repeat(64) }, 'STALE_REVIEW'],
  ['wrong revision', { revisionId: 'revision-old' }, 'STALE_REVIEW'],
  ['stale writer', { expectedRevision: 'revision-old' }, 'STALE_REVISION'],
  ['blank reviewer', { reviewer: ' ' }, 'INVALID_CONTRACT'],
  ['unknown action', { action: 'approve' }, 'INVALID_CONTRACT'],
  ['no actual time', { reviewedAt: 'unknown' }, 'INVALID_CONTRACT'],
  ['no timezone', { reviewedAt: '2026-10-12T10:05:00' }, 'INVALID_CONTRACT'],
  ['reject without reason', { action: 'reject' }, 'INVALID_CONTRACT'],
  ['correct without reason', { action: 'correct' }, 'INVALID_CONTRACT'],
  ['invalid explicit revisit', { action: 'defer', revisitAt: 'unknown' }, 'INVALID_CONTRACT'],
])('%s refuses review without appending', async (_, change, error) => {
  const { store, record } = await setup()
  const result = await reviewExactRevision({ ...reviewRequest(record), ...change }, { store })
  expect(result).toMatchObject({ exitCode: 1, error, status: error.startsWith('STALE') ? 'reconciliation-required' : 'rejected' })
  expect((await store.read(record.id)).history).toHaveLength(record.history.length)
})

test.each([
  ['correct', { reason: 'Recheck regression evidence' }, 'correction-requested'],
  ['reject', { reason: 'Unsupported source conclusion' }, 'rejected'],
  ['defer', { reason: 'Need source receipt', revisitAt: '2026-10-13T10:00:00+08:00' }, 'pending'],
])('%s persists actual review disposition and cannot confirm', async (action, extra, state) => {
  const { store, record } = await setup()
  const result = await reviewExactRevision({ ...reviewRequest(record), action, ...extra }, { store })
  expect(result.review).toMatchObject({ state, ...extra })
  expect(result.verifiedConfirmation).toBe(false)
  expect((await readReviewedEvidence(record.id, { store })).review.state).toBe(state)
})

test('same review source replays once and changed event content conflicts', async () => {
  const { store, record } = await setup()
  const request = reviewRequest(record)
  const first = await reviewExactRevision(request, { store })
  const replay = await reviewExactRevision(request, { store })
  expect(replay).toMatchObject({ exitCode: 0, headRevisionId: first.headRevisionId, save: { replay: true } })
  expect((await store.read(record.id)).history).toHaveLength(record.history.length + 1)
  expect(await reviewExactRevision({ ...request, reason: 'different' }, { store })).toMatchObject({ error: 'SOURCE_CONFLICT' })
})

test('two simultaneous expected-head reviews yield one event and one explicit reconciliation', async () => {
  const { store, record } = await setup()
  const result = await Promise.all([
    reviewExactRevision(reviewRequest(record), { store }),
    reviewExactRevision({ ...reviewRequest(record), action: 'reject', reason: 'Need more source', sourceKey: 'second:review' }, { store }),
  ])
  expect(result.filter(item => item.exitCode === 0)).toHaveLength(1)
  expect(result.find(item => item.exitCode !== 0)).toMatchObject({ error: 'STALE_REVISION', status: 'reconciliation-required' })
  expect((await store.read(record.id)).history).toHaveLength(record.history.length + 1)
})

test.each(['fail', 'blocked', 'inconclusive'])('accepting %s acknowledges saved verdict without confirmation', async status => {
  const { store, record } = await setup(status)
  const result = await reviewExactRevision(reviewRequest(record), { store })
  expect(result).toMatchObject({ exitCode: 0, review: { state: 'accepted' }, verifiedConfirmation: false })
  expect(result.verdict).toBe(status === 'fail' ? 'failed' : status)
})


test('Later leaves exact review pending with unknown revisit and no inferred deadline', async () => {
  const { store, record } = await setup()
  const result = await reviewExactRevision({ ...reviewRequest(record), action: 'defer' }, { store })
  expect(result).toMatchObject({ exitCode: 0, review: { state: 'pending', action: 'defer', disposition: 'deferred',
    revisit: { state: 'unknown' } }, verifiedConfirmation: false })
  expect(result.review.revisitAt).toBeUndefined()
  expect(result.snapshot.dueTime).toEqual(record.snapshot.dueTime)
  expect((await readReviewedEvidence(record.id, { store })).review).toMatchObject({ state: 'pending', disposition: 'deferred' })
})

test('explicit future revisit can be retained without inventing a deferral reason', async () => {
  const { store, record } = await setup()
  const result = await reviewExactRevision({ ...reviewRequest(record), action: 'defer', revisitAt: '2026-10-13T10:00:00+08:00' }, { store })
  expect(result).toMatchObject({ exitCode: 0, review: { state: 'pending', revisit: { state: 'known', value: '2026-10-13T10:00:00+08:00' } } })
  expect(result.review.reason).toBeUndefined()
})

test.each([0, 123, ' ', '', {}, []])('malformed supplied optional deferral reason %j is rejected without coercion', async reason => {
  const { store, record } = await setup()
  const result = await reviewExactRevision({ ...reviewRequest(record), action: 'defer', reason }, { store })
  expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})

test.each([null, 'Await reviewed source'])('optional deferral reason %j preserves only actual text', async reason => {
  const { store, record } = await setup()
  const result = await reviewExactRevision({ ...reviewRequest(record), action: 'defer', reason }, { store })
  expect(result).toMatchObject({ exitCode: 0, review: { state: 'pending', revisit: { state: 'unknown' } } })
  expect(result.review.reason).toBe(reason === null ? undefined : reason)
  const reread = await readReviewedEvidence(record.id, { store })
  expect(reread.review.reason).toBe(reason === null ? undefined : reason)
})

test.each([{ apiVersion: 'q4-workflow/v2' }, { schema: 'q4-workflow-evidence/v2' }])('unsupported review version %j cannot append under v1', async version => {
  const { store, record } = await setup()
  expect(await reviewExactRevision({ ...reviewRequest(record), ...version }, { store }))
    .toMatchObject({ exitCode: 1, error: 'UNSUPPORTED_SCHEMA' })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})
