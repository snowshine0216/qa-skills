import { test, expect } from 'vitest'
import { createEvidenceStore } from '../../../evidence/store.mjs'
import { readMonthlyScorecard, reviewMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { draftFixture, reviewRequest } from './fixtures/workflow.mjs'

test('monthly preparation adopts complete authored scorecard/detail and exact review survives store reload', async () => {
  const f = await draftFixture()
  try {
    expect(f.prepared).toMatchObject({ exitCode: 0, status: 'awaiting-authoring', snapshot: { documents: null,
      period: { start: '2026-10-01T00:00:00+08:00', end: '2026-11-01T00:00:00+08:00', partial: true },
      materialChanges: { reviewTargetMinutes: null, proofWaiver: false } } })
    expect(f.prepared.snapshot.projection.monthly.rows).toHaveLength(6)
    expect(f.prepared.snapshot.projection.monthly.rows[0]).toMatchObject({ baseline: { state: 'unknown' }, current: { state: 'unknown' } })
    expect(f.prepared.snapshot.projection.census.map(row => row.disposition)).toEqual(['uncaptured', 'failed', 'blocked', 'pending', 'rejected', 'interrupted'])
    expect(f.draft).toMatchObject({ exitCode: 0, status: 'draft', review: { state: 'pending' } })
    expect(f.draft.documents.monthly.markdown).toBe(f.authored.monthly.markdown)
    expect(f.draft.documents.detail.markdown).toBe(f.authored.detail.markdown)
    expect(f.draft.snapshot.origin.kind).toBe('supplied')
    const reviewed = await reviewMonthlyScorecard(reviewRequest(f.draft), { store: f.store })
    expect(reviewed).toMatchObject({ exitCode: 0, review: { state: 'accepted' } })
    const reloaded = await readMonthlyScorecard({ id: f.draft.id }, { store: createEvidenceStore({ fixtureRoot: f.root }) })
    expect(reloaded.review.state).toBe('accepted')
    expect(reloaded.documents).toEqual(f.draft.documents)
    expect((await f.store.read(f.draft.id)).kind).toBe('monthly-report')
  } finally { f.cleanup() }
})
