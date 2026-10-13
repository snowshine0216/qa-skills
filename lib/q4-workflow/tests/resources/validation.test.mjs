import { expect, test } from 'vitest'
import { importResources } from '../../resources/workflow.mjs'
import { request, resources, storeFixture, known } from './fixtures.mjs'

const invalidCases = [
  ['negative minutes', data => { data.effort[0].minutes.value = -1 }],
  ['inherited state name', data => { data.effort[0].minutes.state = 'toString' }],
  ['unknown category', data => { data.effort[0].category = 'constructor' }],
  ['missing actor', data => { delete data.effort[0].actor }],
  ['negative trace tokens', data => { data.meters[0].records[0].tokens.value.input = -1 }],
  ['mixed run scope', data => { data.meters[0].records[1].run_id = 'other-run' }],
  ['unconserved allocation', data => { data.allocations = [{ identity: 'trace-one/call-parent', source: 'operator', shares: [{ viewId: 'one', share: 0.8 }, { viewId: 'two', share: 0.8 }] }] }],
  ['inverted interval', data => { data.intervals = [{ sourceId: 'log-one', id: 'bad-clock', kind: 'elapsed', start: '2026-10-13T11:00:00+08:00', end: '2026-10-13T10:00:00+08:00', provenance: 'manual-log' }] }],
]
test.each(invalidCases)('public entry rejects %s before retaining a record', async (name, change) => {
  const store = storeFixture(), data = resources()
  change(data)
  const result = await importResources(request(data), { store })
  expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_RESOURCES' })
  expect(await store.read('resource-work')).toBeNull()
})

test('different resource bytes under the same source identity conflict, and stale CAS preserves the prior snapshot', async () => {
  const store = storeFixture(), supplied = request()
  const first = await importResources(supplied, { store })
  const changed = structuredClone(supplied)
  changed.resources.effort[0].minutes = known(20)
  expect(await importResources(changed, { store })).toMatchObject({ exitCode: 3, error: 'SOURCE_CONFLICT' })
  const stale = { ...supplied, sourceKey: 'entry-two', resources: { ...supplied.resources, sourceId: 'log-two' } }
  expect(await importResources(stale, { store })).toMatchObject({ exitCode: 3, error: 'STALE_REVISION' })
  expect((await store.read(supplied.id)).digest).toBe(first.snapshotDigest)
})

test('invalid supplied rates cannot create a negative calculated expense or a saved source revision', async () => {
  const data = resources(), store = storeFixture()
  data.meters[0].rateAuthority = { schema_version: 1, authority_id: 'supplied-rates', as_of: '2026-10-13', currency: 'USD',
    unit: 'usd_per_million_tokens', models: { opus: { input: -1, output: 10, cache_read: 0, cache_creation: 0 } } }
  const result = await importResources(request(data), { store })
  expect(result).toMatchObject({ exitCode: 1, error: 'INVALID_RESOURCES' })
  expect(await store.read('resource-work')).toBeNull()
})
