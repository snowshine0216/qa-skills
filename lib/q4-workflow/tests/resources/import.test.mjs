import { expect, test } from 'vitest'
import * as boundary from '../../resources/workflow.mjs'
import { request, storeFixture, at } from './fixtures.mjs'

test('explicit resource entry retains source units once across exact replay, current and as-of reads', async () => {
  const store = storeFixture(), supplied = request()
  const first = await boundary.importResources(supplied, { store })
  expect(first.exitCode).toBe(0)
  expect(first.resources.effort.personMinutes).toBe(12)
  expect(first.resources.raw[0]).toEqual(supplied.resources)
  const replay = await boundary.importResources(supplied, { store })
  expect(replay.save.replay).toBe(true)
  expect(replay.revisionId).toBe(first.revisionId)
  expect((await store.read(supplied.id)).history).toHaveLength(1)
  const read = await boundary.readResources(supplied.id, { store, cutoff: at })
  expect(read.resources.usage.units).toHaveLength(2)
  expect(read.snapshotDigest).toBe(first.snapshotDigest)
})
