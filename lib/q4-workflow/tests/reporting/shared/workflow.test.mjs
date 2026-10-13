import { test, expect } from 'vitest'
import { createEvidenceStore } from '../../../evidence/store.mjs'
import { runWeeklyAlignment, continueWeeklyAlignment, readWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup, request } from '../weekly/fixtures/accepted-preview.mjs'
import { authored } from './fixtures/source-bundle.mjs'

test('fresh saved-source continuation adopts both authored documents verbatim and retains honest origin and exact digests', async () => {
  const f = await setup()
  try {
    const checkpoint = await runWeeklyAlignment(request(f.inventoryRef), { store: f.store })
    const supplied = authored(checkpoint)
    const store = createEvidenceStore({ fixtureRoot: f.root })
    const result = await continueWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true, id: checkpoint.id,
      expectedRevision: checkpoint.revisionId, sourceKey: 'fixture:adopt', actor: 'fixture-steward',
      adoptedAt: '2026-10-16T16:07:00+08:00', authored: supplied }, { store })
    expect(result).toMatchObject({ exitCode: 0, status: 'draft', save: { verified: true }, review: { state: 'pending' } })
    const read = await readWeeklyAlignment({ id: checkpoint.id }, { store })
    expect(read.documents.weekly.markdown).toBe(supplied.weekly.markdown)
    expect(read.documents.detail.markdown).toBe(supplied.detail.markdown)
    expect(read.documents.weekly.sha256).toBe(supplied.weekly.sha256)
    expect(read.snapshot.origin.kind).toBe('supplied')
    expect(read.snapshot.origin.provenance).toContain('no model dispatch')
    expect(read.snapshot.preparedAt).toBe('2026-10-16T16:05:00+08:00')
    expect(read.snapshot.adoptedAt).toBe('2026-10-16T16:07:00+08:00')
    expect(read.snapshot.communication.action.state).toBe('unknown')
  } finally { f.cleanup() }
})
