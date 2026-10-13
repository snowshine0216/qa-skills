import { test, expect } from 'vitest'
import { runWeeklyAlignment, importWeeklyAlignment } from '../../../reporting/weekly/workflow.mjs'
import { setup, request } from '../weekly/fixtures/accepted-preview.mjs'
import { exportEvidence } from '../../../recovery/export.mjs'

test('checkpoint write failure supplies same-contract unsaved export and explicit recovery imports it once with no lost source identity', async () => {
  const f = await setup()
  try {
    const failedStore = { read: f.store.read, append: async () => { throw new Error('Fixture disk unavailable') } }
    const failed = await runWeeklyAlignment(request(f.inventoryRef), { store: failedStore })
    expect(failed).toMatchObject({ exitCode: 3, save: { status: 'unsaved', verified: false },
      export: { disposition: 'pending-import', id: 'weekly-fixture', kind: 'weekly-report' } })
    expect(failed.export.snapshot.phase).toBe('awaiting-authoring')
    expect(await f.store.read('weekly-fixture')).toBeNull()
    const imported = await importWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true,
      bundle: JSON.parse(JSON.stringify(failed.export)) }, { store: f.store })
    expect(imported).toMatchObject({ exitCode: 0, status: 'awaiting-authoring', save: { verified: true } })
    expect(imported.snapshot.sourceSetDigest).toBe(failed.export.snapshot.sourceSetDigest)
    const replay = await importWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true, bundle: failed.export }, { store: f.store })
    expect(replay.save.replay).toBe(true)
    expect((await f.store.read('weekly-fixture')).history).toHaveLength(1)
  } finally { f.cleanup() }
})

test('a self-consistent recovery envelope cannot persist a malformed report snapshot', async () => {
  const f = await setup()
  try {
    const checkpoint = await runWeeklyAlignment(request(f.inventoryRef), { store: f.store })
    const exported = exportEvidence({ apiVersion: 'q4-workflow/v1', permitted: true,
      append: { id: 'malformed-report', kind: 'weekly-report', expectedRevision: null,
        sourceKey: 'fixture:malformed', actor: 'fixture-author', recordedAt: '2026-10-16T16:08:00+08:00',
        payload: { ...checkpoint.snapshot, reportId: 'malformed-report', sourceSetDigest: 'a'.repeat(64) } } })
    const result = await importWeeklyAlignment({ apiVersion: 'q4-workflow/v1', permitted: true,
      bundle: exported.export }, { store: f.store })
    expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_REPORT_SNAPSHOT' })
    expect(await f.store.read('malformed-report')).toBeNull()
  } finally { f.cleanup() }
})
