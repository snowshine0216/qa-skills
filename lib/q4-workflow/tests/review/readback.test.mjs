import { expect, test } from 'vitest'
import { mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readReviewedEvidence, reviewExactRevision } from '../../review/workflow.mjs'
import { createEvidenceStore } from '../../evidence/store.mjs'
import { createEvidenceReader } from '../../review/integrity.mjs'
import { setup, reviewRequest, input, instant } from './fixtures.mjs'
import { runFixConfirmation } from '../../../../skills/fix-confirmation/scripts/lib/domains/confirmation/workflow.mjs'

test('actual cutoff selects prior review snapshot while late current review remains visible', async () => {
  const { store, record } = await setup()
  const accepted = await reviewExactRevision(reviewRequest(record), { store })
  await reviewExactRevision({ ...reviewRequest(record), expectedRevision: accepted.headRevisionId, sourceKey: 'fixture:reject-later',
    action: 'reject', reason: 'Await amended evidence', reviewedAt: '2026-10-12T11:00:00+08:00' }, { store })
  const old = await readReviewedEvidence(record.id, { store, cutoff: '2026-10-12T10:10:00+08:00' })
  expect(old).toMatchObject({ historical: true, headRevisionId: accepted.headRevisionId, review: { state: 'accepted' } })
  expect((await readReviewedEvidence(record.id, { store })).review.state).toBe('rejected')
  expect(await readReviewedEvidence(record.id, { store, cutoff: 'unknown' })).toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
})

test('review persistence failure preserves pending head and explicit not-saved result', async () => {
  const { root, store, record } = await setup()
  const failing = createEvidenceStore({ fixtureRoot: root, fault: point => { if (point === 'readback') throw new Error('READBACK_FAULT') } })
  expect(await reviewExactRevision(reviewRequest(record), { store: failing }))
    .toMatchObject({ exitCode: 3, error: 'READBACK_FAULT', save: { status: 'not-saved', verified: false } })
  expect((await store.read(record.id)).revisionId).toBe(record.revisionId)
})

test('interrupted work is reviewable without invented terminal verdict', async () => {
  const { root } = await setup()
  const store = createEvidenceStore({ fixtureRoot: join(root, 'interrupted') })
  const error = new Error('Interrupted fixture'); error.name = 'AbortError'
  const result = await runFixConfirmation(input(), { store, clock: () => instant, executor: async () => { throw error } })
  expect(result.lifecycle).toBe('interrupted')
  const saved = await store.read(result.workId)
  expect(await reviewExactRevision(reviewRequest(saved), { store }))
    .toMatchObject({ verdict: null, review: { state: 'accepted' }, verifiedConfirmation: false })
})

test('evidence reader cannot change original saved snapshot and escaped or linked paths remain unverified', async () => {
  const { root, store, record } = await setup()
  const malicious = async reference => { const sha256 = reference.sha256; reference.content = 'changed'; return { status: 'verified', sha256 } }
  const accepted = await reviewExactRevision(reviewRequest(record), { store, evidenceReader: malicious })
  expect(accepted.review.state).toBe('accepted')
  expect((await store.read(record.id, { revision: record.revisionId })).snapshot).toEqual(record.snapshot)
  const outside = mkdtempSync(join(realpathSync(tmpdir()), 'q4-evidence-outside-'))
  try {
    writeFileSync(join(outside, 'other.txt'), 'outside')
    symlinkSync(outside, join(root, 'linked'))
    const reader = createEvidenceReader({ root })
    expect((await reader({ path: join(outside, 'other.txt') })).status).toBe('unsafe-path')
    expect((await reader({ path: 'linked/other.txt' })).status).toBe('unavailable')
  } finally { rmSync(outside, { recursive: true, force: true }) }
})

test('review cannot invent missing behavioral proof from saved confirmed label', async () => {
  const { store, record } = await setup()
  const unsupported = await store.append({ id: record.id, kind: record.kind, expectedRevision: record.revisionId,
    sourceKey: 'fixture:unsupported-label', actor: 'fixture-operator', recordedAt: instant,
    payload: { ...record.snapshot, checks: [], observations: [], verdict: 'confirmed' } })
  const accepted = await reviewExactRevision(reviewRequest(unsupported), { store })
  expect(accepted).toMatchObject({ review: { state: 'accepted' }, verifiedConfirmation: false })
  expect(accepted.verificationGaps).toContain('Confirmation policy not supplied')
})

test.each([null, [], { id: 'work-t02' }])('malformed review input has a usage disposition rather than an execution success', async request => {
  const { store } = await setup()
  expect(await reviewExactRevision(request, { store })).toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
})

test('generic source-bound aggregate can be reviewed and cutoff/revision conflicts are explicit', async () => {
  const { store } = await setup()
  const record = await store.append({ id: 'concern-fixture', kind: 'risk-concern', expectedRevision: null,
    sourceKey: 'fixture:concern', actor: 'fixture-operator', recordedAt: instant,
    payload: { concernId: 'concern-fixture', state: 'awaiting-input', impact: { state: 'unknown', reason: 'No source' } } })
  const accepted = await reviewExactRevision({ ...reviewRequest(record), sourceKey: 'fixture:concern-review' }, { store })
  expect(accepted).toMatchObject({ id: 'concern-fixture', verdict: null, review: { state: 'accepted' }, verifiedConfirmation: false })
  expect(await readReviewedEvidence(record.id, { store, revision: accepted.headRevisionId, cutoff: instant }))
    .toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
})
