import { expect, test } from 'vitest'
import * as api from '../../goals/api.mjs'
import { request, setup, asOf } from './fixtures/inventory.mjs'
import { domainSnapshot } from './fixtures/measures.mjs'

const reviewRequest = detail => ({ id: detail.id, expectedRevision: detail.headRevisionId, revisionId: detail.resultRevisionId,
  digest: detail.digest, reviewer: 'fixture-steward', sourceKey: 'fixture:review:1', action: 'accept', reviewedAt: '2026-10-13T10:05:00+08:00' })

test('exact review supports declared measures only; later correction is pending and historical acceptance remains', async () => {
  const { store, cleanup } = setup()
  try {
    const payload = domainSnapshot()
    expect(await api.importGoalEvidence(request(payload), { store })).toMatchObject({ exitCode: 0 })
    const first = await api.readGoalEvidence({ id: payload.inventoryId }, { store })
    const accepted = await api.reviewGoalEvidence(reviewRequest(first), { store })
    expect(accepted).toMatchObject({ exitCode: 0, review: { state: 'accepted' }, attainment: { state: 'not-evaluated' } })
    expect(accepted.goals[1].metrics[0]).toMatchObject({ supportStatus: 'reviewed-source-declaration', ratio: { state: 'source-declared', value: 0.8 } })
    const goals = structuredClone(payload.goals); goals[1].records[0].metadata.obligations.passed = ['o1']
    const corrected = await api.correctGoalEvidence({ ...reviewRequest(accepted), sourceKey: 'fixture:correction:1',
      actor: 'fixture-steward', recordedAt: '2026-10-13T10:07:00+08:00', actualAt: asOf,
      source: 'register', reason: 'Corrected supplied obligation evidence', changes: { goals } }, { store })
    expect(corrected).toMatchObject({ exitCode: 0, review: { state: 'pending' } })
    expect(corrected.goals[1].metrics[0].ratio.value).toBeNull()
    expect(corrected.reviewHistory).toEqual(expect.arrayContaining([expect.objectContaining({ staleForCurrent: true })]))
    const historical = await api.readGoalEvidence({ id: payload.inventoryId, revision: accepted.headRevisionId }, { store })
    expect(historical).toMatchObject({ review: { state: 'accepted' }, historical: true })
    expect(historical.snapshot.goals[1].records[0].metadata.obligations.passed).toEqual([])
    expect(await api.reviewGoalEvidence(reviewRequest(first), { store })).toMatchObject({ exitCode: 0, save: { replay: true } })
    expect(await api.reviewGoalEvidence({ ...reviewRequest(first), sourceKey: 'fixture:stale' }, { store }))
      .toMatchObject({ exitCode: 1, status: 'reconciliation-required' })
  } finally { cleanup() }
})

test('supplied current source as-of drift stales current exact acceptance and requires reconciliation', async () => {
  const { store, cleanup } = setup()
  try {
    const payload = domainSnapshot(); await api.importGoalEvidence(request(payload), { store })
    const first = await api.readGoalEvidence({ id: payload.inventoryId }, { store })
    const accepted = await api.reviewGoalEvidence(reviewRequest(first), { store })
    const currentSources = payload.sources.map(({ sourceId, sha256, version, status }) =>
      ({ sourceId, sha256, version, status, asOf: '2026-10-14T10:00:00+08:00' }))
    const stale = await api.readGoalEvidence({ id: payload.inventoryId, currentSources }, { store })
    expect(stale).toMatchObject({ review: { state: 'stale' }, sourceReconciliation: { state: 'required' } })
    expect(stale.goals[1].metrics[0].ratio.value).toBeNull()
    expect(await api.reviewGoalEvidence({ ...reviewRequest(accepted), sourceKey: 'fixture:drift', currentSources }, { store }))
      .toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
  } finally { cleanup() }
})
