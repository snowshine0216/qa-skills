import { test, expect } from 'vitest'
import { digestBytes } from '../../../evidence/codec.mjs'
import { reviewWeeklyAlignment, correctWeeklyAlignment, readWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { draftFixture, reviewRequest } from './fixtures/draft.mjs'

test('wording correction appends a pending report while preserving exact historical accepted bytes and source reviews', async () => {
  const f = await draftFixture()
  try {
    const accepted = await reviewWeeklyAlignment(reviewRequest(f.draft), { store: f.store })
    const markdown = f.supplied.weekly.markdown.replace('Feedback requested:', 'Updated feedback requested:')
    const corrected = await correctWeeklyAlignment({ id: accepted.id, apiVersion: 'q4-workflow/v1', permitted: true,
      expectedRevision: accepted.headRevisionId, revisionId: accepted.resultRevisionId, digest: accepted.digest,
      binding: reviewRequest(f.draft).binding, actor: 'fixture-steward', sourceKey: 'fixture:wording-correction',
      recordedAt: '2026-10-16T16:12:00+08:00', actualAt: '2026-10-16T16:11:00+08:00',
      source: 'Explicit supplied wording revision', reason: 'Clarify the feedback question',
      authored: { ...f.supplied, weekly: { markdown, sha256: digestBytes(markdown) },
        origin: { ...f.supplied.origin, actualAt: '2026-10-16T16:11:00+08:00' } } }, { store: f.store })
    expect(corrected).toMatchObject({ exitCode: 0, review: { state: 'pending' } })
    expect(corrected.documents.weekly.markdown).toBe(markdown)
    expect(corrected.snapshot.materialChanges.wordingChanged).toBe(true)
    expect(corrected.reviewHistory[0].staleForCurrent).toBe(true)
    const historical = await readWeeklyAlignment({ id: accepted.id, revision: accepted.headRevisionId }, { store: f.store })
    expect(historical.review.state).toBe('accepted')
    expect(historical.documents.weekly.markdown).toBe(f.supplied.weekly.markdown)
    expect((await f.store.read(f.inventoryRef.id)).revisionId).toBe(f.inventoryRef.revisionId)
  } finally { f.cleanup() }
})

test('wording correction cannot claim an invented authoring origin', async () => {
  const f = await draftFixture()
  try {
    const result = await correctWeeklyAlignment({ id: f.draft.id, apiVersion: 'q4-workflow/v1', permitted: true,
      expectedRevision: f.draft.headRevisionId, revisionId: f.draft.resultRevisionId, digest: f.draft.digest,
      binding: reviewRequest(f.draft).binding, actor: 'fixture-steward', sourceKey: 'fixture:invalid-origin',
      recordedAt: '2026-10-16T16:12:00+08:00', actualAt: '2026-10-16T16:11:00+08:00',
      source: 'Explicit supplied wording', reason: 'Clarify feedback',
      authored: { ...f.supplied, origin: { ...f.supplied.origin, kind: 'automatically-proven-model-dispatch' } } }, { store: f.store })
    expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_AUTHORING_ORIGIN' })
    expect((await f.store.read(f.draft.id)).history).toHaveLength(2)
  } finally { f.cleanup() }
})
