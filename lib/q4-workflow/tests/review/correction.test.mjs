import { expect, test } from 'vitest'
import { reviewExactRevision, readReviewedEvidence } from '../../review/workflow.mjs'
import { appendEvidenceCorrection } from '../../review/correction.mjs'
import { normalizeFcCorrection } from '../../../../skills/fix-confirmation/scripts/lib/domains/review/correction.mjs'
import { setup, reviewRequest, observation } from './fixtures.mjs'

const correctionRequest = (record, expectedRevision) => ({ id: record.id, expectedRevision,
  revisionId: record.revisionId, digest: record.digest, sourceKey: 'fixture:correction', actor: 'fixture-operator',
  recordedAt: '2026-10-12T10:10:00+08:00', actualAt: '2026-10-12T10:08:00+08:00',
  source: 'reviewed supplied recheck', reason: 'New behavioral failure contradicts prior pass',
  changes: { observations: [{ ...observation('fail'), checkId: 'repro' }] } })

test('accepted pass becomes pending correction then accepted failure with immutable as-of prior bytes', async () => {
  const { store, record } = await setup()
  const accepted = await reviewExactRevision(reviewRequest(record), { store })
  const request = correctionRequest(record, accepted.headRevisionId)
  const corrected = await appendEvidenceCorrection(request, { store, normalizeCorrection: normalizeFcCorrection })
  expect(corrected).toMatchObject({ exitCode: 0, verdict: 'failed', review: { state: 'pending' }, verifiedConfirmation: false })
  expect(corrected.snapshot.correction).toMatchObject({ source: request.source, reason: request.reason,
    actor: request.actor, actualAt: request.actualAt, recordedAt: request.recordedAt,
    predecessorResult: record.revisionId })
  const historical = await readReviewedEvidence(record.id, { store, revision: accepted.headRevisionId })
  expect(historical).toMatchObject({ digest: record.digest, verdict: 'confirmed', review: { state: 'accepted' } })
  expect(historical.snapshot).toEqual(record.snapshot)
  const failure = await reviewExactRevision({ ...reviewRequest(await store.read(record.id)), sourceKey: 'fixture:review-failure' }, { store })
  expect(failure).toMatchObject({ verdict: 'failed', review: { state: 'accepted' }, verifiedConfirmation: false })
  expect(failure.reviewHistory).toHaveLength(2)
  expect(failure.reviewHistory[0].staleForCurrent).toBe(true)
  expect((await store.read(record.id)).history.filter(item => item.sourceKey === request.sourceKey)).toHaveLength(1)
  const replay = await appendEvidenceCorrection(request, { store, normalizeCorrection: normalizeFcCorrection })
  expect(replay).toMatchObject({ verdict: 'failed', review: { state: 'accepted' }, save: { replay: true } })
})

test.each([
  ['reason', { reason: '' }, 'INVALID_CONTRACT'],
  ['source', { source: ' ' }, 'INVALID_CONTRACT'],
  ['actor', { actor: ' ' }, 'INVALID_CONTRACT'],
  ['actual time', { actualAt: 'unknown' }, 'INVALID_CONTRACT'],
  ['changed target', { changes: { target: { artifact: 'new-build' } } }, 'RELATED_WORK_REQUIRED'],
  ['changed scope', { changes: { scope: 'different checks' } }, 'RELATED_WORK_REQUIRED'],
  ['invented verdict', { changes: { verdict: 'confirmed' } }, 'INVALID_CORRECTION'],
  ['changed attempt', { changes: { attemptId: 'other' } }, 'INVALID_CORRECTION'],
  ['duplicate check', { changes: { observations: [{ ...observation(), checkId: 'repro' }, { ...observation(), checkId: 'repro' }] } }, 'INVALID_OBSERVATION'],
])('correction with %s is refused with prior acceptance intact', async (_, change, error) => {
  const { store, record } = await setup()
  const accepted = await reviewExactRevision(reviewRequest(record), { store })
  const result = await appendEvidenceCorrection({ ...correctionRequest(record, accepted.headRevisionId), ...change },
    { store, normalizeCorrection: normalizeFcCorrection })
  expect(result).toMatchObject({ exitCode: 1, error })
  expect((await readReviewedEvidence(record.id, { store })).review.state).toBe('accepted')
  expect((await store.read(record.id)).revisionId).toBe(accepted.headRevisionId)
})

test('FC corrections require verdict policy and stale correction cannot overwrite later review', async () => {
  const { store, record } = await setup()
  expect(await appendEvidenceCorrection(correctionRequest(record, record.revisionId), { store }))
    .toMatchObject({ exitCode: 2, error: 'MISSING_DEPENDENCY' })
  const accepted = await reviewExactRevision(reviewRequest(record), { store })
  expect(await appendEvidenceCorrection(correctionRequest(record, record.revisionId), { store, normalizeCorrection: normalizeFcCorrection }))
    .toMatchObject({ exitCode: 1, error: 'STALE_REVISION' })
  expect((await store.read(record.id)).revisionId).toBe(accepted.headRevisionId)
})

test('fresh result appended through store invalidates acceptance even when it carries previous review metadata', async () => {
  const { store, record } = await setup()
  const accepted = await reviewExactRevision(reviewRequest(record), { store })
  const head = await store.read(record.id)
  const saved = await store.append({ id: record.id, kind: record.kind, expectedRevision: accepted.headRevisionId,
    actor: 'fixture-operator', recordedAt: '2026-10-12T10:10:00+08:00', sourceKey: 'fixture:next-result',
    payload: { ...head.snapshot, verdict: 'failed' } })
  const fresh = await readReviewedEvidence(record.id, { store })
  expect(fresh).toMatchObject({ resultRevisionId: saved.revisionId, verdict: 'failed', review: { state: 'pending' } })
  expect(fresh.reviewHistory[0].staleForCurrent).toBe(true)
})

test('correction preserves carried prior-attempt check identities, source, actor, time and resources', async () => {
  const { store, record } = await setup()
  const original = record.snapshot.observations[0]
  const carried = { ...original, actor: 'original-operator', sourceKey: 'fixture:original-check',
    eventTime: { state: 'known', value: '2026-10-12T09:00:00+08:00', source: 'fixture execution' },
    effort: { state: 'unknown', reason: 'Original active effort unknown' }, usage: { state: 'unknown', reason: 'Original usage unknown' } }
  const attempts = [{ attemptId: original.attemptId, actor: 'original-operator', effort: carried.effort, usage: carried.usage },
    { attemptId: 'attempt-current', actor: 'current-operator', effort: { state: 'unknown' }, usage: { state: 'unknown' } }]
  const saved = await store.append({ id: record.id, kind: record.kind, expectedRevision: record.revisionId,
    sourceKey: 'fixture:carried-result', actor: 'current-operator', recordedAt: '2026-10-12T10:15:00+08:00',
    payload: { ...record.snapshot, attemptId: 'attempt-current', attempts, observations: [carried] } })
  const corrected = await appendEvidenceCorrection({ ...correctionRequest(saved, saved.revisionId),
    changes: { limitations: ['Reviewed source limitation'] } }, { store, normalizeCorrection: normalizeFcCorrection })
  expect(corrected.exitCode).toBe(0)
  expect(corrected.snapshot.observations[0]).toEqual(carried)
  expect(corrected.snapshot.attempts).toEqual(attempts)
  expect((await store.read(record.id, { revision: saved.revisionId })).snapshot.observations[0]).toEqual(carried)
})

test('new actual corrected observation keeps explicit identity, actor, time and source', async () => {
  const { store, record } = await setup()
  const actual = { ...observation('fail'), checkId: 'repro', attemptId: 'attempt-actual', resultId: 'result-actual',
    actor: 'actual-operator', sourceKey: 'fixture:actual-check', eventTime: { state: 'known', value: '2026-10-12T10:08:00+08:00', source: 'actual fixture execution' },
    evidence: observation('fail').evidence.map(item => ({ ...item, evidenceId: 'evidence-actual' })) }
  const result = await appendEvidenceCorrection({ ...correctionRequest(record, record.revisionId), changes: { observations: [actual] } },
    { store, normalizeCorrection: normalizeFcCorrection })
  expect(result).toMatchObject({ exitCode: 0, verdict: 'failed' })
  expect(result.snapshot.observations[0]).toMatchObject({ attemptId: 'attempt-actual', resultId: 'result-actual',
    actor: actual.actor, sourceKey: actual.sourceKey, eventTime: actual.eventTime, evidence: [{ evidenceId: 'evidence-actual' }] })
})

test.each([
  { attemptId: 0 }, { resultId: {} }, { evidence: [{ ...observation().evidence[0], evidenceId: ' ' }] },
])('malformed supplied observation identity %j is rejected without inventing identity', async malformed => {
  const { store, record } = await setup()
  const result = await appendEvidenceCorrection({ ...correctionRequest(record, record.revisionId),
    changes: { observations: [{ ...observation(), checkId: 'repro', ...malformed }] } },
    { store, normalizeCorrection: normalizeFcCorrection })
  expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_OBSERVATION' })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})

test.each([null, [], { id: 'work-t02' }])('malformed correction input %j returns input error', async request => {
  const { store } = await setup()
  expect(await appendEvidenceCorrection(request, { store, normalizeCorrection: normalizeFcCorrection }))
    .toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
})

test.each([null, { ...observation(), checkId: 'repro', evidence: {} }, { ...observation(), checkId: 'repro', evidence: [null] }])('malformed observation shape %j returns input error without write', async invalid => {
  const { store, record } = await setup()
  const result = await appendEvidenceCorrection({ ...correctionRequest(record, record.revisionId), changes: { observations: [invalid] } },
    { store, normalizeCorrection: normalizeFcCorrection })
  expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_OBSERVATION' })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})

test.each([{ apiVersion: 'q4-workflow/v2' }, { schema: 'q4-workflow-evidence/v2' }])('unsupported correction version %j cannot append under v1', async version => {
  const { store, record } = await setup()
  expect(await appendEvidenceCorrection({ ...correctionRequest(record, record.revisionId), ...version }, { store, normalizeCorrection: normalizeFcCorrection }))
    .toMatchObject({ exitCode: 1, error: 'UNSUPPORTED_SCHEMA' })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})

test('correction replay after a fresh result with carried review metadata matches its own source event', async () => {
  const { store, record } = await setup()
  const accepted = await reviewExactRevision(reviewRequest(record), { store })
  const head = await store.read(record.id)
  const fresh = await store.append({ id: record.id, kind: record.kind, expectedRevision: accepted.headRevisionId,
    sourceKey: 'fixture:fresh-with-old-review', actor: 'fixture-operator', recordedAt: '2026-10-12T10:15:00+08:00',
    payload: { ...head.snapshot, limitations: ['New source limitation'] } })
  const request = { ...correctionRequest(fresh, fresh.revisionId), changes: { limitations: ['Corrected source limitation'] } }
  const corrected = await appendEvidenceCorrection(request, { store, normalizeCorrection: normalizeFcCorrection })
  expect(corrected).toMatchObject({ exitCode: 0, review: { state: 'pending' } })
  const replay = await appendEvidenceCorrection(request, { store, normalizeCorrection: normalizeFcCorrection })
  expect(replay).toMatchObject({ exitCode: 0, headRevisionId: corrected.headRevisionId, save: { replay: true } })
  expect((await store.read(record.id)).history.filter(item => item.sourceKey === request.sourceKey)).toHaveLength(1)
})
