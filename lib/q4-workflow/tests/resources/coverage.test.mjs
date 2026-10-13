import { expect, test } from 'vitest'
import { importResources, readResources } from '../../resources/workflow.mjs'
import { request, resources, storeFixture, known, money } from './fixtures.mjs'

const complete = () => ({ ...resources(), meters: [], effort: [], usage: [money('one', 10)],
  coverage: { status: 'complete', expectedUsage: ['billed-one/one'], expectedEffort: [], omissions: [] },
  evaluation: { acceptedOutputIds: ['work-a', 'work-a'], outputUnit: 'unique final work output', arm: 'assisted', scenario: 'triage',
    asOf: '2026-10-13T10:00:00+08:00', followUp: 'complete', quality: 'acceptable', comparability: 'verified',
    setupAllocation: { state: 'not-applicable', reason: 'No setup in fixture' } } })

test('complete all-attempt cost per unique accepted output has a denominator; zero accepted outputs has no ratio', async () => {
  const data = complete(), store = storeFixture()
  const saved = await importResources(request(data), { store })
  expect(saved.resources.cost.perAcceptedOutput).toEqual([{ currency: 'USD', value: 10, denominator: 1, measurement: 'billed' }])
  expect(saved.resources.evaluation).toEqual(data.evaluation)
  data.evaluation.acceptedOutputIds = []
  const empty = await importResources({ ...request(data), id: 'zero-work', sourceKey: 'zero-case' }, { store })
  expect(empty.resources.cost.perAcceptedOutput).toBeNull()
})

test('known-zero and not-applicable expense remain separate from unavailable model-rate usage', async () => {
  const data = complete()
  data.usage = [money('one', 0), { ...money('none', 0), amount: { state: 'not-applicable', reason: 'No applicable service', source: 'operator' } }]
  data.coverage.expectedUsage.push('billed-one/none')
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.cost.totals).toEqual([{ currency: 'USD', value: 0 }])
  expect(saved.resources.usage.units.map(unit => unit.cost.status)).toEqual(['billed', 'not-applicable'])
  expect(saved.resources.cost.status).toBe('complete')
})

test('currencies partition without exchange and setup stays distinct from per-case operational cost', async () => {
  const data = complete()
  data.usage = [money('one', 10), money('euro', 5, { amount: { ...known(5, 'provider-receipt'), currency: 'EUR', basis: 'billed' } }),
    money('setup', 2, { purpose: 'setup' })]
  data.coverage.expectedUsage.push('billed-one/euro', 'billed-one/setup')
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.cost.totals).toEqual([{ currency: 'USD', value: 12 }, { currency: 'EUR', value: 5 }])
  expect(saved.resources.cost.operationalTotals).toEqual([{ currency: 'USD', value: 10 }, { currency: 'EUR', value: 5 }])
  expect(saved.resources.cost.setupTotals).toEqual([{ currency: 'USD', value: 2 }])
})

test.each(['quality', 'comparability', 'followUp'])('unverified %s evidence blocks corresponding savings while preserving the supplied evaluation scope', async gate => {
  const data = complete()
  data.evaluation[gate] = 'unknown'
  const saved = await importResources(request(data), { store: storeFixture() })
  expect(saved.resources.cost.savingClaimPermitted).toBe(false)
  expect(saved.resources.effort.savingClaimPermitted).toBe(false)
  expect(saved.resources.evaluation[gate]).toBe('unknown')
})
