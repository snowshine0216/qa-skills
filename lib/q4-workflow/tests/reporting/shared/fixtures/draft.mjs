import { runWeeklyAlignment, continueWeeklyAlignment } from '../../../../reporting/weekly/workflow.mjs'
import { setup, request } from '../../weekly/fixtures/accepted-preview.mjs'
import { authored } from './source-bundle.mjs'

export async function draftFixture() {
  const f = await setup()
  const checkpoint = await runWeeklyAlignment(request(f.inventoryRef), { store: f.store })
  const supplied = authored(checkpoint)
  const adoption = { apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
    expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:adopt', actor: 'fixture-steward',
    adoptedAt: '2026-10-16T16:07:00+08:00', authored: supplied }
  const draft = await continueWeeklyAlignment(adoption, { store: f.store })
  return { ...f, checkpoint, supplied, adoption, draft }
}
export const reviewRequest = draft => ({ apiVersion: 'q4-workflow/v1', id: draft.id, expectedRevision: draft.headRevisionId,
  revisionId: draft.resultRevisionId, digest: draft.digest, sourceKey: 'fixture:report:review',
  reviewer: 'fixture-steward', action: 'accept', reviewedAt: '2026-10-16T16:10:00+08:00',
  binding: { sourceSetDigest: draft.snapshot.sourceSetDigest, documentSetDigest: draft.snapshot.documentSetDigest,
    requestDigest: draft.snapshot.requestDigest } })
