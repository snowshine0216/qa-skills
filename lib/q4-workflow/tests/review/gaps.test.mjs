import { expect, test } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { reviewExactRevision, readReviewedEvidence } from '../../review/workflow.mjs'
import { createEvidenceReader } from '../../review/integrity.mjs'
import { runFixConfirmation } from '../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'
import { setup, input, observation, instant, reviewRequest } from './fixtures.mjs'

const actions = [ ['accept', {}, 'accepted'], ['correct', { reason: 'Known evidence limitation' }, 'correction-requested'],
  ['reject', { reason: 'Known evidence limitation' }, 'rejected'], ['defer', {}, 'pending'] ]

async function limitedResult(store, root, limitation) {
  const supplied = observation()
  const reference = supplied.evidence[0]
  writeFileSync(join(root, 'limited.txt'), reference.content)
  const variants = {
    'no-proof': [],
    'known-missing': [{ ...reference, content: undefined, path: 'missing.txt' }],
    'unavailable': [{ ...reference, inaccessible: true }],
    'integrity': [{ ...reference, sha256: '0'.repeat(64), path: 'limited.txt' }],
    'accessibility': [{ ...reference, content: undefined, path: 'limited.txt' }],
    'target': [{ ...reference, target: { ...reference.target, artifact: 'different-build' }, path: 'limited.txt' }],
  }
  const evidence = JSON.parse(JSON.stringify(variants[limitation]))
  const response = await runFixConfirmation({ ...input(), workId: 'work-gap', sourceKey: 'fixture:gap' },
    { store, clock: () => instant, executor: async () => ({ ...supplied, evidence }) })
  expect(response).toMatchObject({ exitCode: 0, verdict: 'inconclusive' })
  return store.read(response.workId)
}

test.each(['no-proof', 'known-missing', 'unavailable', 'integrity', 'accessibility', 'target']
  .flatMap(gap => actions.map(([action, extra, state]) => [gap, action, extra, state])))
('initial %s permits %s acknowledging inconclusive evidence', async (gap, action, extra, state) => {
  const { root, store } = await setup()
  const record = await limitedResult(store, root, gap)
  const request = { ...reviewRequest(record), action, ...extra }
  const reader = createEvidenceReader({ root })
  const reviewed = await reviewExactRevision(request, { store, evidenceReader: reader })
  expect(reviewed).toMatchObject({ exitCode: 0, verdict: 'inconclusive', review: { state }, verifiedConfirmation: false })
  expect(await readReviewedEvidence(record.id, { store, evidenceReader: reader })).toMatchObject({ review: { state }, verdict: 'inconclusive' })
  expect(await reviewExactRevision(request, { store, evidenceReader: reader })).toMatchObject({ save: { replay: true }, review: { state } })
  expect(await reviewExactRevision({ ...request, sourceKey: 'fixture:stale-gap' }, { store, evidenceReader: reader }))
    .toMatchObject({ error: 'STALE_REVISION', status: 'reconciliation-required' })
  expect(await reviewExactRevision({ ...request, reason: 'Changed source content' }, { store, evidenceReader: reader }))
    .toMatchObject({ error: 'SOURCE_CONFLICT' })
  expect((await store.read(record.id, { revision: record.revisionId })).snapshot).toEqual(record.snapshot)
})

test('genuinely unavailable proof stays unknown; later actual availability is observable drift', async () => {
  const { root, store } = await setup()
  const record = await limitedResult(store, root, 'known-missing')
  const reader = createEvidenceReader({ root }), request = reviewRequest(record)
  const accepted = await reviewExactRevision(request, { store, evidenceReader: reader })
  expect(accepted.review.evidenceReadback[0]).toMatchObject({ status: 'missing', sha256: null })
  expect(await readReviewedEvidence(record.id, { store, evidenceReader: reader })).toMatchObject({ review: { state: 'accepted' } })
  writeFileSync(join(root, 'missing.txt'), observation().evidence[0].content)
  expect(await readReviewedEvidence(record.id, { store, evidenceReader: reader })).toMatchObject({ review: { state: 'stale' }, verdict: 'inconclusive' })
  expect(await reviewExactRevision(request, { store, evidenceReader: reader })).toMatchObject({ save: { replay: true }, review: { state: 'stale' } })
  expect(await readReviewedEvidence(record.id, { store, revision: accepted.headRevisionId, evidenceReader: reader }))
    .toMatchObject({ historical: true, review: { state: 'accepted' }, verifiedConfirmation: false })
})

test('actual source-binding metadata drift with unchanged bytes requires reconciliation without verdict upgrade', async () => {
  const { root, store } = await setup()
  const record = await limitedResult(store, root, 'integrity')
  const metadata = join(root, 'source-binding.txt')
  writeFileSync(metadata, JSON.stringify({ artifact: 'original-source' }))
  const readBytes = createEvidenceReader({ root })
  const reader = async reference => ({ ...await readBytes(reference), binding: JSON.parse(readFileSync(metadata, 'utf8')) })
  const request = reviewRequest(record)
  const accepted = await reviewExactRevision(request, { store, evidenceReader: reader })
  expect(accepted).toMatchObject({ exitCode: 0, review: { state: 'accepted' } })
  writeFileSync(metadata, JSON.stringify({ artifact: 'changed-source' }))
  const stale = await readReviewedEvidence(record.id, { store, evidenceReader: reader })
  expect(stale).toMatchObject({ review: { state: 'stale' }, verdict: 'inconclusive', verifiedConfirmation: false })
  expect(stale.integrity.bindings[0].sha256).toBe(accepted.integrity.bindings[0].sha256)
  expect(await reviewExactRevision({ ...request, expectedRevision: accepted.headRevisionId, sourceKey: 'fixture:binding-rereview' },
    { store, evidenceReader: reader })).toMatchObject({ error: 'STALE_EVIDENCE', status: 'reconciliation-required' })
  expect(await readReviewedEvidence(record.id, { store, revision: accepted.headRevisionId, evidenceReader: reader }))
    .toMatchObject({ historical: true, review: { state: 'accepted' }, verdict: 'inconclusive' })
})

test('known negative evidence flags cannot authorize a path escape', async () => {
  const { root, store, record } = await setup('fail')
  const limited = await store.append({ id: record.id, kind: record.kind, expectedRevision: record.revisionId,
    sourceKey: 'fixture:unsafe-reference', actor: 'fixture-operator', recordedAt: instant,
    payload: { ...record.snapshot, observations: record.snapshot.observations.map(item => ({ ...item,
      evidence: item.evidence.map(reference => ({ ...reference, integrity: false, path: '../outside.txt' })) })) } })
  expect(await reviewExactRevision(reviewRequest(limited), { store, evidenceReader: createEvidenceReader({ root }) }))
    .toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
  expect((await store.read(record.id)).revisionId).toBe(limited.revisionId)
})

test.each([{ status: 'verified', sha256: 123 }, { status: 'mismatch', sha256: {} }, { status: 'invented' }])
('malformed boundary readback %j cannot be retained as known limitation', async receipt => {
  const { root, store } = await setup()
  const record = await limitedResult(store, root, 'integrity')
  expect(await reviewExactRevision(reviewRequest(record), { store, evidenceReader: async () => receipt }))
    .toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})

test('retained initial negative bytes changing before first review require reconciliation', async () => {
  const { root, store } = await setup()
  const record = await limitedResult(store, root, 'integrity')
  writeFileSync(join(root, 'limited.txt'), 'Changed after captured source before first review')
  expect(await reviewExactRevision(reviewRequest(record), { store, evidenceReader: createEvidenceReader({ root }) }))
    .toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})
