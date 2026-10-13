import { expect, test } from 'vitest'
import { importResources, readResources } from '../../resources/workflow.mjs'
import { request, resources, storeFixture, known, money } from './fixtures.mjs'

const sample = () => ({ ...resources(), meters: [], effort: [],
  coverage: { status: 'complete', expectedUsage: ['billed-one/total', 'billed-one/child-a', 'billed-one/child-b'], expectedEffort: [], omissions: [] },
  usage: [money('total', 150, { covers: ['billed-one/child-a', 'billed-one/child-b'] }), money('child-a', 100), money('child-b', 50)] })

test('declared cumulative and component expenses count once while retaining all raw identities', async () => {
  const saved = await importResources(request(sample()), { store: storeFixture() })
  expect(saved.resources.usage.units).toHaveLength(3)
  expect(saved.resources.cost.totals).toEqual([{ currency: 'USD', value: 150 }])
  expect(saved.resources.usage.countedIdentities).toEqual(['billed-one/total'])
  expect(saved.resources.usage.coveredIdentities).toEqual(['billed-one/child-a', 'billed-one/child-b'])
})

test('a shared expense conserves declared allocations across goal/period views without adding stored units', async () => {
  const store = storeFixture(), data = sample()
  data.usage[0].shared = true
  data.allocations = [{ identity: 'billed-one/total', source: 'reviewer-declaration',
    shares: [{ viewId: 'goal-a/week-one', share: 0.6 }, { viewId: 'goal-b/week-one', share: 0.4 }] }]
  const saved = await importResources(request(data), { store })
  const first = await readResources(saved.id, { store, viewId: 'goal-a/week-one' })
  const second = await readResources(saved.id, { store, viewId: 'goal-b/week-one' })
  expect(first.resources.cost.totals).toEqual([{ currency: 'USD', value: 90 }])
  expect(second.resources.cost.totals).toEqual([{ currency: 'USD', value: 60 }])
  expect((await readResources(saved.id, { store })).resources.cost.totals).toEqual([{ currency: 'USD', value: 150 }])
  expect((await store.read(saved.id)).history).toHaveLength(1)
})

test('undeclared shared allocation and known missing units stay partial with no complete ratio', async () => {
  const data = sample()
  data.usage = [money('total', 100, { shared: true })]
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.cost.status).toBe('partial')
  expect(saved.resources.coverage.missingUsage).toEqual(['billed-one/child-a', 'billed-one/child-b'])
  expect(saved.resources.cost.perAcceptedOutput).toBeNull()
})

test('shared report-review person-minutes use declared conserved allocations in views and preserve the original actor log', async () => {
  const data = sample(), store = storeFixture()
  data.effort = [{ sourceId: 'log-one', id: 'shared-review', actor: 'reviewer', attemptId: 'report-review', category: 'report-review',
    shared: true, minutes: known(10) }]
  data.coverage.expectedEffort = ['log-one/shared-review']
  data.allocations = [{ identity: 'log-one/shared-review', source: 'reviewer-declaration', shares: [{ viewId: 'goal-a', share: 0.6 }, { viewId: 'goal-b', share: 0.4 }] }]
  const saved = await importResources(request(data), { store })
  const first = await readResources(saved.id, { store, viewId: 'goal-a' })
  const second = await readResources(saved.id, { store, viewId: 'goal-b' })
  expect(first.resources.effort.personMinutes).toBe(6)
  expect(second.resources.effort.personMinutes).toBe(4)
  expect(saved.resources.effort.personMinutes).toBe(10)
  expect(first.resources.effort.entries[0].minutes.value).toBe(10)
})
