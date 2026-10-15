import { test, expect } from 'vitest'
import { runMonthlyScorecard, readMonthlyScorecard } from '../../../reporting/monthly/workflow.mjs'
import { authoringManifest } from '../../../reporting/shared/authoring.mjs'
import { fixture, request } from './fixtures/workflow.mjs'

test('new monthly preparation manifests match the verified snapshot and pending replay', async () => {
  const f = await fixture()
  try {
    const first = f.prepared, read = await readMonthlyScorecard({ id: first.id }, { store: f.store })
    expect(read.exitCode).toBe(0)
    expect(first.manifest).toEqual(authoringManifest(read.snapshot, 'monthly'))
    const replay = await runMonthlyScorecard(request(f.inventoryRef), { store: f.store })
    expect(replay).toMatchObject({ exitCode: 0, resultRevisionId: first.revisionId, digest: first.digest, save: { replay: true } })
    expect(replay.snapshot).toEqual(first.snapshot)
    expect(authoringManifest(replay.snapshot, 'monthly')).toEqual(first.manifest)
  } finally { f.cleanup() }
})
