import { test, expect } from 'vitest'
import { runMonthlyScorecard, continueMonthlyScorecard, reviewMonthlyScorecard, readMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { fixture, request, supplied, reviewRequest } from './fixtures/workflow.mjs'
import { fcSource } from '../shared/fixtures/fc-sources.mjs'

test('monthly can retain six decision-relevant reviewed source results, deduplicate shared resources and show 12-minute review with no cap', async () => {
  const f = await fixture()
  try {
    const refs = []
    for (let i = 1; i <= 6; i++) refs.push(await fcSource(f.store, i, i % 2 ? 'fail' : 'blocked'))
    const prepared = await runMonthlyScorecard({ ...request(f.inventoryRef), id: 'monthly-six-source', sourceKey: 'fixture:six-source', sourceRefs: refs }, { store: f.store })
    expect(prepared.exitCode).toBe(0)
    const authored = supplied(prepared)
    authored.selectedResults = prepared.snapshot.projection.reviewedResults.map(row => ({ id: row.id, revisionId: row.revisionId,
      digest: row.digest, decisionRelevance: 'Retain every negative source for monthly decisions', value: { state: 'unknown', reason: 'Customer value unknown' } }))
    const adopted = await continueMonthlyScorecard({ apiVersion: 'q4-workflow/v1', permitted: true, id: prepared.id,
      expectedRevision: prepared.revisionId, sourceKey: 'fixture:six-source-adopt', actor: 'fixture-steward',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored }, { store: f.store })
    expect(adopted.exitCode, adopted.error).toBe(0)
    expect(adopted.snapshot.projection.resources.effort.personMinutes).toBe(12)
    expect(adopted.snapshot.projection.resources.raw).toHaveLength(6)
    expect(adopted.snapshot.projection.resources.activeSourceIds).toEqual(['log-one'])
    const ledger = { schema: 'q4-resources/v1', sourceId: 'month-review', coverage: { status: 'complete', expectedUsage: [],
      expectedEffort: ['month-review/month-extra', 'month-review/weekly-shared'], omissions: [] },
      effort: [{ sourceId: 'month-review', id: 'month-extra', actor: 'fixture-steward', category: 'report-review', attemptId: 'monthly-review',
        minutes: { state: 'known', value: 12, provenance: 'manual-log', source: 'Monthly extra effort log' } },
      { sourceId: 'month-review', id: 'weekly-shared', actor: 'fixture-steward', category: 'report-review', burden: 'weekly-review', attemptId: 'weekly-review',
        minutes: { state: 'known', value: 11, provenance: 'manual-log', source: 'Retained weekly effort log' } }],
      meters: [], usage: [], intervals: [], allocations: [{ identity: 'month-review/weekly-shared', source: 'Original shared allocation',
        shares: [{ viewId: 'weekly-monthly-detail', share: 1 }] }] }
    expect((await reviewMonthlyScorecard(reviewRequest(adopted, { reviewResources: ledger }), { store: f.store })).exitCode).toBe(0)
    const read = await readMonthlyScorecard({ id: prepared.id }, { store: f.store })
    expect(read.snapshot.materialChanges.reviewTargetMinutes).toBeNull()
    expect(read.review.reviewResources).toEqual(ledger)
    expect(read.review.resourceProjection.effort.personMinutes).toBe(23)
    expect(read.review.resourceProjection.effort.entries[0].minutes.value).toBe(12)
    expect(read.review.resourceProjection.effort.burdens).toHaveLength(1)
    expect(read.review.resourceProjection.effort.burdens[0]).toMatchObject({ kind: 'weekly-review', targetMinutes: 10, waiver: false })
    expect(read.snapshot.projection.resources.cost.status).not.toBe('measured-bill')
  } finally { f.cleanup() }
})
