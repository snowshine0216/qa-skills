import { expect, test } from 'vitest'
import { runWeeklyAlignment, continueWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { request } from './fixtures/accepted-preview.mjs'
import { fullFixture } from '../shared/fixtures/full-inventory.mjs'
import { fullAuthoring } from '../shared/fixtures/full-authoring.mjs'

test('accepted-preview authored golden preserves reviewed negative selection, complete population detail and withheld full-coverage claims', async () => {
  const f = await fullFixture()
  try {
    const checkpoint = await runWeeklyAlignment({ ...request(f.inventoryRef), sourceRefs: f.sourceRefs }, { store: f.store })
    const supplied = await fullAuthoring(checkpoint, f.store)
    const draft = await continueWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
      expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:full:adopt', actor: 'fixture-steward',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: supplied }, { store: f.store })
    expect(draft.exitCode).toBe(0)
    expect(draft.documents.weekly.markdown).toBe(supplied.weekly.markdown)
    expect(draft.documents.detail.markdown).toBe(supplied.detail.markdown)
    expect(draft.snapshot.selectedResults.map(result => result.id)).toEqual(['work-1', 'work-2', 'work-3'])
    expect(draft.snapshot.projection.coverage.fullCoveragePermitted).toBe(false)
    expect(draft.documents.weekly.markdown).toContain('Reviewed failure work-1')
    expect(draft.documents.weekly.markdown).toContain('no-output')
    expect(draft.documents.detail.markdown).toContain('eligible-8 | work-8 | unknown | unknown')
    expect(draft.documents.detail.markdown).toContain('partial 12 person-minutes')
    expect(draft.documents.detail.markdown).toContain('sole approver and one trial')
    expect(draft.documents.weekly.markdown).toContain('Tradeoff:')
    expect(draft.snapshot.communication.send.state).toBe('unknown')
  } finally { f.cleanup() }
})
