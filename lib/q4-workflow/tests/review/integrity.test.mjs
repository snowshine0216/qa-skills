import { expect, test } from 'vitest'
import { writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { reviewExactRevision, readReviewedEvidence } from '../../review/workflow.mjs'
import { createEvidenceReader } from '../../review/integrity.mjs'
import { runFixConfirmation } from '../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'
import { setup, reviewRequest, observation, instant, input } from './fixtures.mjs'

test('changed evidence bytes require reread and stale accepted current view preserves historical acceptance', async () => {
  const { store, record } = await setup()
  const available = async evidence => ({ status: 'verified', sha256: evidence.sha256 })
  const changed = async () => ({ status: 'mismatch', sha256: '0'.repeat(64) })
  const accepted = await reviewExactRevision(reviewRequest(record), { store, evidenceReader: available })
  expect(accepted.review.state).toBe('accepted')
  const stale = await readReviewedEvidence(record.id, { store, evidenceReader: changed })
  expect(stale).toMatchObject({ review: { state: 'stale' }, verifiedConfirmation: false, integrity: { valid: false } })
  const historic = await readReviewedEvidence(record.id, { store, revision: accepted.headRevisionId, evidenceReader: changed })
  expect(historic).toMatchObject({ historical: true, review: { state: 'accepted' }, verifiedConfirmation: false })
  const denied = await reviewExactRevision({ ...reviewRequest(record), expectedRevision: accepted.headRevisionId,
    sourceKey: 'changed:review' }, { store, evidenceReader: changed })
  expect(denied).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE', status: 'reconciliation-required' })
  expect((await store.read(record.id)).history.at(-1).revisionId).toBe(accepted.headRevisionId)
})

test.each(['missing', 'mismatch'])('real retained path becoming %s stales acceptance without changing original records', async mode => {
  const { root, store, record } = await setup()
  const file = join(root, 'retained.txt'), supplied = observation()
  writeFileSync(file, supplied.evidence[0].content)
  const payload = { ...record.snapshot, observations: record.snapshot.observations.map(item => ({ ...item,
    evidence: item.evidence.map(evidence => ({ ...evidence, path: 'retained.txt' })) })) }
  const result = await store.append({ id: record.id, kind: record.kind, expectedRevision: record.revisionId,
    sourceKey: 'fixture:path', actor: 'fixture-operator', recordedAt: instant, payload })
  const reader = createEvidenceReader({ root })
  const accepted = await reviewExactRevision(reviewRequest(result), { store, evidenceReader: reader })
  expect(accepted.review.state).toBe('accepted')
  if (mode === 'missing') unlinkSync(file); else writeFileSync(file, 'Changed sanitized bytes')
  const stale = await readReviewedEvidence(record.id, { store, evidenceReader: reader })
  expect(stale.review.state).toBe('stale')
  expect(stale.integrity.issues[0].status).toBe(mode)
  expect((await store.read(record.id, { revision: result.revisionId })).digest).toBe(result.digest)
})


async function initialTargetGap(store, evidencePath) {
  const supplied = { ...input(), workId: 'work-initial-gap', sourceKey: 'fixture:initial-gap', target: null }
  const observed = observation()
  const response = await runFixConfirmation(supplied, { store, clock: () => instant, executor: async () => ({ ...observed,
    evidence: observed.evidence.map(reference => ({ ...reference, ...(evidencePath ? { path: evidencePath } : {}) })) }) })
  expect(response.verdict).toBe('inconclusive')
  return store.read(response.workId)
}

test.each([
  ['accept', {}, 'accepted'], ['correct', { reason: 'Expected target identity missing' }, 'correction-requested'],
  ['reject', { reason: 'Expected target identity missing' }, 'rejected'], ['defer', {}, 'pending'],
])('known initial binding gap permits %s under inconclusive verdict without waiving proof', async (action, extra, state) => {
  const { store } = await setup()
  const record = await initialTargetGap(store)
  const result = await reviewExactRevision({ ...reviewRequest(record), sourceKey: 'fixture:initial-gap-review', action, ...extra }, { store })
  expect(result).toMatchObject({ exitCode: 0, verdict: 'inconclusive', review: { state }, verifiedConfirmation: false,
    integrity: { valid: false, reviewable: true } })
  expect(result.snapshot.target).toBeNull()
  expect((await readReviewedEvidence(record.id, { store })).review.state).toBe(state)
  expect((await store.read(record.id, { revision: record.revisionId })).snapshot).toEqual(record.snapshot)
})

test.each(['missing', 'mismatch'])('artifact becoming %s after accepted initial target gap still stales current acceptance', async mode => {
  const { root, store } = await setup()
  const file = join(root, 'initial-gap.txt'); writeFileSync(file, observation().evidence[0].content)
  const record = await initialTargetGap(store, 'initial-gap.txt')
  const reader = createEvidenceReader({ root })
  const accepted = await reviewExactRevision(reviewRequest(record), { store, evidenceReader: reader })
  expect(accepted).toMatchObject({ exitCode: 0, verdict: 'inconclusive', review: { state: 'accepted' }, verifiedConfirmation: false })
  if (mode === 'missing') unlinkSync(file); else writeFileSync(file, 'Changed sanitized content')
  expect(await readReviewedEvidence(record.id, { store, evidenceReader: reader })).toMatchObject({ review: { state: 'stale' }, verifiedConfirmation: false })
  expect(await reviewExactRevision({ ...reviewRequest(record), expectedRevision: accepted.headRevisionId, sourceKey: 'fixture:changed-limited-review' },
    { store, evidenceReader: reader })).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
  expect(await readReviewedEvidence(record.id, { store, revision: accepted.headRevisionId, evidenceReader: reader }))
    .toMatchObject({ review: { state: 'accepted' }, historical: true, digest: record.digest })
})


test.each(['integrity', 'accessible'].flatMap(flag => ['missing', 'mismatch'].map(mode => [flag, mode])))
('accepted initial %s limitation becomes stale after actual %s', async (flag, mode) => {
  const { root, store, record } = await setup('fail')
  const file = join(root, 'negative.txt'); writeFileSync(file, observation('fail').evidence[0].content)
  const limited = await store.append({ id: record.id, kind: record.kind, expectedRevision: record.revisionId,
    sourceKey: 'fixture:negative-reference', actor: 'fixture-operator', recordedAt: instant,
    payload: { ...record.snapshot, observations: record.snapshot.observations.map(item => ({ ...item,
      evidence: item.evidence.map(reference => ({ ...reference, path: 'negative.txt', [flag]: false })) })) } })
  const reader = createEvidenceReader({ root })
  const accepted = await reviewExactRevision(reviewRequest(limited), { store, evidenceReader: reader })
  expect(accepted).toMatchObject({ exitCode: 0, verdict: 'failed', review: { state: 'accepted' }, verifiedConfirmation: false })
  if (mode === 'missing') unlinkSync(file); else writeFileSync(file, 'Changed actual negative evidence')
  expect(await readReviewedEvidence(record.id, { store, evidenceReader: reader })).toMatchObject({ review: { state: 'stale' } })
  expect(await reviewExactRevision({ ...reviewRequest(limited), expectedRevision: accepted.headRevisionId,
    sourceKey: 'fixture:negative-rereview' }, { store, evidenceReader: reader }))
    .toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE', status: 'reconciliation-required' })
  expect(await readReviewedEvidence(record.id, { store, revision: accepted.headRevisionId, evidenceReader: reader }))
    .toMatchObject({ historical: true, digest: limited.digest, review: { state: 'accepted' }, verifiedConfirmation: false })
  expect((await store.read(record.id, { revision: limited.revisionId })).snapshot).toEqual(limited.snapshot)
})
