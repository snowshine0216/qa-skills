import { test, expect } from 'vitest'
import { digestBytes } from '../../../evidence/codec.mjs'
import { continueMonthlyScorecard, runMonthlyScorecard, reviewMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { fixture, supplied, draftFixture, reviewRequest } from './fixtures/workflow.mjs'

const adoption = (f, authored = supplied(f.prepared)) => ({ apiVersion: 'q4-workflow/v1', permitted: true,
  id: f.prepared.id, expectedRevision: f.prepared.revisionId, actor: 'fixture-steward', sourceKey: 'fixture:bad-adopt',
  adoptedAt: '2026-10-16T16:07:00+08:00', authored })
test('missing/stub/weekly-only/wrong-digest/drifted bindings and stale revisions never write an adopted report', async () => {
  const f = await fixture()
  try {
    const authored = supplied(f.prepared), before = await f.store.read(f.prepared.id)
    const invalid = [null, { ...authored, monthly: undefined }, { ...authored, detail: undefined },
      { ...authored, monthly: { markdown: '# Generic stub', sha256: digestBytes('# Generic stub') } },
      { ...authored, monthly: { ...authored.monthly, sha256: 'a'.repeat(64) } },
      { ...authored, binding: { ...authored.binding, sourceSetDigest: 'b'.repeat(64) } },
      { ...authored, origin: { ...authored.origin, kind: 'dispatch-proven-by-fixture' } }]
    for (const value of invalid) {
      expect((await continueMonthlyScorecard(adoption(f, value), { store: f.store })).exitCode).not.toBe(0)
      expect(await f.store.read(before.id)).toEqual(before)
    }
    expect(await continueMonthlyScorecard({ ...adoption(f), expectedRevision: 'wrong' }, { store: f.store }))
      .toMatchObject({ exitCode: 1, error: 'STALE_REVISION' })
    expect(await f.store.read(before.id)).toEqual(before)
    const changed = await f.store.append({ id: f.inventoryRef.id, kind: 'goal-inventory', expectedRevision: f.inventoryRef.revisionId,
      actor: 'fixture-source-owner', sourceKey: 'fixture:changed-inventory', recordedAt: '2026-10-16T16:06:00+08:00',
      payload: { ...(await f.store.read(f.inventoryRef.id)).snapshot, asOf: '2026-10-16T16:01:00+08:00' } })
    expect(changed.revisionId).not.toBe(f.inventoryRef.revisionId)
    expect(await continueMonthlyScorecard(adoption(f), { store: f.store })).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
    expect(await f.store.read(before.id)).toEqual(before)
  } finally { f.cleanup() }
})

test('a forged private monthly projection cannot be adopted even with internally recomputed source/request digests', async () => {
  const f = await fixture()
  try {
    const snapshot = structuredClone(f.prepared.snapshot)
    snapshot.projection.monthly.rows[0].population.id = 'invented-population'
    snapshot.projection.monthly.factRows[0] = snapshot.projection.monthly.factRows[0].replace('population-customer', 'invented-population')
    const { digestValue } = await import('../../../evidence/codec.mjs')
    snapshot.requestDigest = digestValue({ authoringBinding: { reportId: snapshot.reportId, period: snapshot.period,
      asOf: snapshot.asOf, sourceSetDigest: snapshot.sourceSetDigest }, projection: snapshot.projection, preparedAt: snapshot.preparedAt })
    snapshot.authoringBinding.requestDigest = snapshot.requestDigest
    const forged = await f.store.append({ id: f.prepared.id, kind: 'monthly-report', expectedRevision: f.prepared.revisionId,
      sourceKey: 'fixture:forged', actor: 'fixture', recordedAt: '2026-10-16T16:06:00+08:00', payload: snapshot })
    const checkpoint = { ...f.prepared, snapshot, revisionId: forged.revisionId }
    const document = supplied(checkpoint), before = await f.store.read(f.prepared.id)
    expect((await continueMonthlyScorecard(adoption({ ...f, prepared: checkpoint }, document), { store: f.store })).exitCode).not.toBe(0)
    expect(await f.store.read(before.id)).toEqual(before)
  } finally { f.cleanup() }
})

test('bare Later leaves review pending; supplied blank reasons, wrong document/source/review bindings cannot mutate it', async () => {
  const f = await draftFixture()
  try {
    const before = await f.store.read(f.draft.id)
    for (const extra of [{ action: 'defer', reason: '' }, { action: 'reject' }, { action: 'correct' },
      { binding: { ...f.draft.binding, documentSetDigest: 'c'.repeat(64) } }, { digest: 'd'.repeat(64) }]) {
      expect((await reviewMonthlyScorecard(reviewRequest(f.draft, extra), { store: f.store })).exitCode).not.toBe(0)
      expect(await f.store.read(before.id)).toEqual(before)
    }
    const later = await reviewMonthlyScorecard(reviewRequest(f.draft, { action: 'defer' }), { store: f.store })
    expect(later.exitCode).toBe(0)
    expect(later.review.state).toBe('pending')
    expect(later.reviewHistory.at(-1)).not.toHaveProperty('reason')
  } finally { f.cleanup() }
})
