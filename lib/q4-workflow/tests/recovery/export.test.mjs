import { expect, test } from 'vitest'
import * as exporting from '../../recovery/export.mjs'
import { importEvidence } from '../../recovery/import.mjs'
import { failedCloseout, request } from './fixtures/fc.mjs'

test('explicit manual export retains absent skill/run links, original identity and unknown time/resources until import', async () => {
  const fixture = await failedCloseout()
  try {
    const original = fixture.bundle
    const exported = exporting.exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true,
      append: { id: original.id, kind: original.kind, expectedRevision: original.expectedRevision,
        sourceKey: original.sourceKey, actor: original.actor, recordedAt: original.recordedAt, payload: original.snapshot } })
    expect(exported).toMatchObject({ exitCode: 0, status: 'pending-import', save: { status: 'unsaved', verified: false },
      capture: { savedContribution: 0, pendingImport: true }, export: { disposition: 'pending-import' } })
    expect(exported.export).toEqual(original)
    expect(exported.export.snapshot.skillId).toBeUndefined()
    expect(exported.export.snapshot.runId).toBeUndefined()
    expect(exported.export.snapshot.eventTime.state).toBe('unknown')
    expect(exported.export.snapshot.effort.state).toBe('unknown')
    expect((await importEvidence(request(exported.export), { store: fixture.store })).exitCode).toBe(0)
  } finally { fixture.cleanup() }
})

test('malformed explicit export is a usage error without an unsaved-content disclosure', () => {
  for (const append of [undefined, null, [], { id: 'work-malformed', kind: 'fc-work', expectedRevision: null }]) {
    const operation = { apiVersion: 'q4-workflow/v1', permitted: true, ...(append === undefined ? {} : { append }) }
    expect(exporting.exportEvidence(operation)).toMatchObject({ exitCode: 1, error: 'INVALID_CONTRACT' })
  }
})
