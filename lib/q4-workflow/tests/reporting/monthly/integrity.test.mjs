import { test, expect } from 'vitest'
import { exportEvidence } from '../../../recovery/export.mjs'
import { importMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { draftFixture } from './fixtures/workflow.mjs'

test('even a self-consistent monthly recovery envelope cannot write a draft with absent/fabricated origin or foreign document keys', async () => {
  const f = await draftFixture()
  try {
    const before = await f.store.read(f.draft.id)
    const variants = [null, { kind: 'fixture-proves-model', actor: 'fixture', provenance: 'invented', actualAt: '2026-10-16T16:06:00+08:00' },
      { ...f.authored.origin, actualAt: '2026-10-17T16:06:00+08:00' }]
    for (const origin of variants) {
      const exported = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true, append: { id: before.id, kind: before.kind,
        expectedRevision: before.revisionId, actor: 'fixture', sourceKey: 'fixture:forged-origin', recordedAt: '2026-10-16T16:08:00+08:00',
        payload: { ...before.snapshot, origin } } })
      expect(exported.exitCode).toBe(0)
      expect((await importMonthlyScorecard({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: exported.export }, { store: f.store })).exitCode).not.toBe(0)
      expect(await f.store.read(before.id)).toEqual(before)
    }
  } finally { f.cleanup() }
})
