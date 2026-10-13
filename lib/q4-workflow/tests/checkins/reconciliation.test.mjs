import { expect, test } from 'vitest'
import { runCheckin, continueCheckin } from '../../checkins/workflow.mjs'
import { recordConcern, reviewRiskEvidence, readRiskEvidence } from '../../risk/workflow.mjs'
import { source } from '../risk/fixtures.mjs'
import { digestValue } from '../../evidence/codec.mjs'
import { at, setup, request } from './fixtures.mjs'

test('new owned source revision requires explicit reconciliation on continuation, then yields a new material batch without overwriting history', async () => {
  const fixture = await setup(), first = await runCheckin(request(fixture.concern), fixture)
  const saved = await fixture.store.read('concern-9')
  const facts = { ...fixture.concern.snapshot.facts, impact: { credible: true, kind: 'release-impact', description: 'New fixture release risk', actualAt: at } }
  const updated = await recordConcern({ id: 'concern-9', expectedRevision: saved.revisionId, sourceKey: 'new-risk-source', actor: 'steward',
    recordedAt: at, facts, source: source(facts, at) }, fixture)
  await reviewRiskEvidence({ id: updated.id, expectedRevision: updated.revisionId, revisionId: updated.revisionId, digest: updated.digest,
    sourceKey: 'new-risk-review', reviewer: 'reviewer', reviewedAt: at, action: 'accept' }, fixture)
  const current = await readRiskEvidence('concern-9', fixture)
  const input = request(current, { sourceKey: 'reconciled-checkin', expectedRevision: first.revisionId,
    resume: { revisionId: first.revisionId, digest: first.snapshotDigest } })
  expect(await continueCheckin(input, fixture)).toMatchObject({ exitCode: 1, error: 'STALE_REVISION', status: 'reconciliation-required' })
  const result = await continueCheckin({ ...input, reconciliation: { previousConcernRefDigest: digestValue(first.snapshot.concernRef), source: 'explicit reviewed source reread', reason: 'New release impact accepted' } }, fixture)
  expect(result.exitCode).toBe(0)
  expect(result.snapshot.batch.materialRevision).not.toBe(first.snapshot.batch.materialRevision)
  expect(result.snapshot.batch.reasons).toContain('release-impact')
  expect(result.snapshot.newStandalone).toBe(true)
  expect(result.snapshot.sourceHistory).toHaveLength(2)
})

test('a caller cannot create a second prompt/reminder stream for the same concern under an arbitrary new ID', async () => {
  const fixture = await setup(), first = await runCheckin(request(fixture.concern), fixture)
  const second = await runCheckin(request(fixture.concern, { id: 'another-stream', sourceKey: 'another-source' }), fixture)
  expect(second).toMatchObject({ exitCode: 1, error: 'INVALID_CHECKIN' })
  expect((await fixture.store.read(first.id)).history).toHaveLength(1)
})
