import { test, expect } from 'vitest'
import { runMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { runWeeklyAlignment, continueWeeklyAlignment, reviewWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { reviewGoalEvidence, readGoalEvidence } from '../../../goals/api.mjs'
import { setup, request as weeklyRequest } from '../weekly/fixtures/accepted-preview.mjs'
import { authored } from '../shared/fixtures/source-bundle.mjs'
import { reviewRequest } from '../shared/fixtures/draft.mjs'
import { request } from './fixtures/workflow.mjs'

test('first monthly report reuses unchanged exact reviewed weekly source facts without claiming its review grants source truth', async () => {
  const f = await setup()
  try {
    const inventory = await readGoalEvidence({ id: f.inventoryRef.id }, { store: f.store })
    const acceptedInventory = await reviewGoalEvidence({ id: inventory.id, expectedRevision: inventory.headRevisionId,
      revisionId: inventory.resultRevisionId, digest: inventory.digest, sourceKey: 'fixture:reusable-inventory-review',
      reviewer: 'fixture-steward', action: 'accept', reviewedAt: '2026-10-15T10:00:00+08:00' }, { store: f.store })
    const ref = { id: inventory.id, revisionId: acceptedInventory.headRevisionId, digest: acceptedInventory.save.digest }
    const p = await runWeeklyAlignment(weeklyRequest(ref), { store: f.store })
    const draft = await continueWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true, id: p.id, expectedRevision: p.revisionId,
      sourceKey: 'fixture:weekly-reuse-adopt', actor: 'fixture-steward', adoptedAt: '2026-10-16T16:07:00+08:00', authored: authored(p) }, { store: f.store })
    const reviewed = await reviewWeeklyAlignment(reviewRequest(draft), { store: f.store })
    const prepared = await runMonthlyScorecard({ ...request(ref), asOf: '2026-10-17T10:00:00+08:00', preparedAt: '2026-10-17T10:05:00+08:00',
      sourceRefs: [{ id: reviewed.id, revisionId: reviewed.headRevisionId, digest: reviewed.save.digest }] }, { store: f.store })
    expect(prepared.exitCode).toBe(0)
    expect(prepared.snapshot.materialChanges.unchangedReviewedFacts.map(row => row.id)).toContain(inventory.id)
    expect(prepared.snapshot.projection.monthly.weeklyFactReuse).toMatchObject({ reportIds: [reviewed.id], factIds: [inventory.id] })
    expect(prepared.snapshot.materialChanges.reviewTargetMinutes).toBeNull()
  } finally { f.cleanup() }
})
