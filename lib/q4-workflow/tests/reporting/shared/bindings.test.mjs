import { test, expect } from 'vitest'
import { readWeeklyAlignment, reviewWeeklyAlignment, continueWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { draftFixture, reviewRequest } from './fixtures/draft.mjs'

test('upstream source revision drift stales current report acceptance and blocks fresh adoption while historical report bytes remain readable', async () => {
  const f = await draftFixture()
  try {
    const accepted = await reviewWeeklyAlignment(reviewRequest(f.draft), { store: f.store })
    const source = await f.store.read(f.inventoryRef.id)
    await f.store.append({ id: source.id, kind: source.kind, expectedRevision: source.revisionId,
      actor: 'fixture-source-owner', sourceKey: 'fixture:source:changed', recordedAt: '2026-10-16T16:15:00+08:00',
      payload: { ...source.snapshot, asOf: '2026-10-16T16:14:00+08:00' } })
    const current = await readWeeklyAlignment({ id: accepted.id }, { store: f.store })
    expect(current).toMatchObject({ review: { state: 'stale' }, sourceReconciliation: { state: 'required' } })
    expect(await reviewWeeklyAlignment({ ...reviewRequest(f.draft), sourceKey: 'fixture:stale-review' }, { store: f.store }))
      .toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
    const historical = await readWeeklyAlignment({ id: accepted.id, revision: accepted.headRevisionId }, { store: f.store })
    expect(historical.review.state).toBe('accepted')
    expect(historical.documents.weekly.markdown).toBe(f.supplied.weekly.markdown)
    expect(await continueWeeklyAlignment({ ...f.adoption, sourceKey: 'fixture:stale-adopt',
      expectedRevision: accepted.headRevisionId }, { store: f.store })).toMatchObject({ exitCode: 1, error: 'STALE_EVIDENCE' })
  } finally { f.cleanup() }
})
