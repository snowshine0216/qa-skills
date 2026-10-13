import { expect, test } from 'vitest'
import { importResources, readResources } from '../../resources/workflow.mjs'
import { request, resources, storeFixture, known, at } from './fixtures.mjs'

test('a sourced correction changes current minutes once and preserves raw history and exact as-of evidence', async () => {
  const store = storeFixture(), first = await importResources(request(), { store })
  const corrected = resources()
  corrected.sourceId = 'corrected-one'
  corrected.correction = { replacesSourceId: 'log-one', reason: 'Reviewed preparation log', source: 'reviewer-log' }
  corrected.effort[0].minutes = known(6)
  const result = await importResources({ ...request(corrected), sourceKey: 'manual-correction',
    expectedRevision: first.revisionId, recordedAt: '2026-10-13T11:00:00+08:00' }, { store })
  expect(result.exitCode).toBe(0)
  expect(result.resources.effort.personMinutes).toBe(13)
  expect(result.resources.raw).toHaveLength(2)
  expect(result.resources.activeSourceIds).toEqual(['corrected-one'])
  const historical = await readResources(first.id, { store, cutoff: at })
  expect(historical.resources.effort.personMinutes).toBe(12)
  expect(historical.snapshotDigest).toBe(first.snapshotDigest)
  expect(result.snapshotDigest).not.toBe(first.snapshotDigest)
})
